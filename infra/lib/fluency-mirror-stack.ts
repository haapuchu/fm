import * as path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as cdk from 'aws-cdk-lib';
import * as apigwv2 from 'aws-cdk-lib/aws-apigatewayv2';
import { HttpLambdaIntegration, HttpUrlIntegration } from 'aws-cdk-lib/aws-apigatewayv2-integrations';
import * as cloudfront from 'aws-cdk-lib/aws-cloudfront';
import * as origins from 'aws-cdk-lib/aws-cloudfront-origins';
import * as cognito from 'aws-cdk-lib/aws-cognito';
import * as dynamodb from 'aws-cdk-lib/aws-dynamodb';
import * as iam from 'aws-cdk-lib/aws-iam';
import * as lambda from 'aws-cdk-lib/aws-lambda';
import { NodejsFunction, OutputFormat } from 'aws-cdk-lib/aws-lambda-nodejs';
import * as logs from 'aws-cdk-lib/aws-logs';
import * as s3 from 'aws-cdk-lib/aws-s3';
import * as s3deploy from 'aws-cdk-lib/aws-s3-deployment';
import { Construct } from 'constructs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const projectRoot = path.resolve(__dirname, '..', '..');

export class FluencyMirrorStack extends cdk.Stack {
  constructor(scope: Construct, id: string, props?: cdk.StackProps) {
    super(scope, id, props);

    const transcribeRegion = 'ap-southeast-1';
    const skipCloudFront = this.node.tryGetContext('skipCloudFront') === 'true';

    // Frontend hosting S3 Bucket (declared before ApiFunction so Lambda/HTTP API can serve SPA + static assets)
    const webBucket = new s3.Bucket(this, 'WebBucket', {
      encryption: s3.BucketEncryption.S3_MANAGED,
      blockPublicAccess: skipCloudFront
        ? new s3.BlockPublicAccess({
            blockPublicAcls: true,
            ignorePublicAcls: true,
            blockPublicPolicy: false,
            restrictPublicBuckets: false,
          })
        : s3.BlockPublicAccess.BLOCK_ALL,
      enforceSSL: true,
      removalPolicy: cdk.RemovalPolicy.DESTROY,
      autoDeleteObjects: true,
    });
    if (skipCloudFront) {
      webBucket.addToResourcePolicy(
        new iam.PolicyStatement({
          actions: ['s3:GetObject'],
          principals: [new iam.AnyPrincipal()],
          resources: [
            webBucket.arnForObjects('assets/*'),
            webBucket.arnForObjects('aws-config.json'),
            webBucket.arnForObjects('pcm-worklet.js'),
            webBucket.arnForObjects('credits.html'),
          ],
        })
      );
    }

    // 1. Amazon DynamoDB (Provisioned 5 RCU/WCU fits permanently inside Always Free 25 RCU/WCU)
    const table = new dynamodb.Table(this, 'FluencyMirrorTable', {
      partitionKey: { name: 'PK', type: dynamodb.AttributeType.STRING },
      sortKey: { name: 'SK', type: dynamodb.AttributeType.STRING },
      billingMode: dynamodb.BillingMode.PROVISIONED,
      readCapacity: 5,
      writeCapacity: 5,
      encryption: dynamodb.TableEncryption.AWS_MANAGED,
      removalPolicy: cdk.RemovalPolicy.DESTROY,
    });

    // 2. Amazon S3 Media Bucket (encrypted 16 kHz WAV sessions & resumes, 14-day auto-expiry)
    const mediaBucket = new s3.Bucket(this, 'MediaBucket', {
      encryption: s3.BucketEncryption.S3_MANAGED,
      blockPublicAccess: s3.BlockPublicAccess.BLOCK_ALL,
      enforceSSL: true,
      removalPolicy: cdk.RemovalPolicy.DESTROY,
      autoDeleteObjects: true,
      cors: [
        {
          allowedMethods: [s3.HttpMethods.GET, s3.HttpMethods.PUT, s3.HttpMethods.HEAD],
          allowedOrigins: ['*'],
          allowedHeaders: ['*'],
          maxAge: 3600,
        },
      ],
      lifecycleRules: [
        {
          id: 'ExpireSessionAudioAfter14Days',
          prefix: 'sessions/',
          expiration: cdk.Duration.days(14),
        },
      ],
    });

    // 3. Amazon Cognito User Pool (Always Free up to 10k+ MAUs) + Guest-capable Identity Pool
    const userPool = new cognito.UserPool(this, 'UserPool', {
      selfSignUpEnabled: true,
      signInAliases: { email: true },
      autoVerify: { email: true },
      standardAttributes: {
        email: { required: true, mutable: true },
      },
      passwordPolicy: {
        minLength: 8,
        requireLowercase: true,
        requireUppercase: true,
        requireDigits: true,
        requireSymbols: false,
      },
      accountRecovery: cognito.AccountRecovery.EMAIL_ONLY,
      removalPolicy: cdk.RemovalPolicy.DESTROY,
    });

    const userPoolClient = userPool.addClient('WebClient', {
      generateSecret: false,
      authFlows: {
        userSrp: true,
        userPassword: true,
      },
      preventUserExistenceErrors: true,
    });

    const identityPool = new cognito.CfnIdentityPool(this, 'IdentityPool', {
      identityPoolName: 'fluency_mirror_identities',
      allowUnauthenticatedIdentities: true,
      cognitoIdentityProviders: [
        {
          clientId: userPoolClient.userPoolClientId,
          providerName: userPool.userPoolProviderName,
        },
      ],
    });

    const guestTranscribeRole = new iam.Role(this, 'GuestTranscribeRole', {
      assumedBy: new iam.FederatedPrincipal(
        'cognito-identity.amazonaws.com',
        {
          StringEquals: { 'cognito-identity.amazonaws.com:aud': identityPool.ref },
          'ForAnyValue:StringLike': { 'cognito-identity.amazonaws.com:amr': 'unauthenticated' },
        },
        'sts:AssumeRoleWithWebIdentity'
      ),
    });

    guestTranscribeRole.addToPolicy(
      new iam.PolicyStatement({
        actions: ['transcribe:StartStreamTranscriptionWebSocket'],
        resources: ['*'],
      })
    );

    const authTranscribeRole = new iam.Role(this, 'AuthTranscribeRole', {
      assumedBy: new iam.FederatedPrincipal(
        'cognito-identity.amazonaws.com',
        {
          StringEquals: { 'cognito-identity.amazonaws.com:aud': identityPool.ref },
          'ForAnyValue:StringLike': { 'cognito-identity.amazonaws.com:amr': 'authenticated' },
        },
        'sts:AssumeRoleWithWebIdentity'
      ),
    });

    authTranscribeRole.addToPolicy(
      new iam.PolicyStatement({
        actions: ['transcribe:StartStreamTranscriptionWebSocket'],
        resources: ['*'],
      })
    );

    new cognito.CfnIdentityPoolRoleAttachment(this, 'IdentityPoolRoleAttachment', {
      identityPoolId: identityPool.ref,
      roles: {
        unauthenticated: guestTranscribeRole.roleArn,
        authenticated: authTranscribeRole.roleArn,
      },
    });

    // 4. AWS Lambda API Function (Node.js 22, Always Free tier 1M requests + 400k GB-sec/mo)
    const apiLogGroup = new logs.LogGroup(this, 'ApiLogGroup', {
      retention: logs.RetentionDays.ONE_WEEK,
      removalPolicy: cdk.RemovalPolicy.DESTROY,
    });

    const apiFn = new NodejsFunction(this, 'ApiFunction', {
      entry: path.join(projectRoot, 'server', 'lambda.js'),
      projectRoot,
      depsLockFilePath: path.join(projectRoot, 'package-lock.json'),
      handler: 'handler',
      runtime: lambda.Runtime.NODEJS_22_X,
      architecture: lambda.Architecture.ARM_64,
      memorySize: 512,
      timeout: cdk.Duration.seconds(29),
      logGroup: apiLogGroup,
      environment: {
        AWS_TRANSCRIBE_REGION: transcribeRegion,
        BEDROCK_MODEL_ID: 'global.amazon.nova-2-lite-v1:0',
        BEDROCK_FALLBACK_MODEL_ID: 'apac.amazon.nova-lite-v1:0',
        BEDROCK_FAST_MODEL_ID: 'apac.amazon.nova-micro-v1:0',
        POLLY_VOICE_ID: 'Kajal',
        POLLY_ENGINE: 'neural',
        DDB_TABLE_NAME: table.tableName,
        S3_MEDIA_BUCKET: mediaBucket.bucketName,
        S3_WEB_BUCKET: webBucket.bucketName,
        COGNITO_IDENTITY_POOL_ID: identityPool.ref,
        COGNITO_USER_POOL_ID: userPool.userPoolId,
        COGNITO_USER_POOL_CLIENT_ID: userPoolClient.userPoolClientId,
        TRANSCRIBE_VOCAB_PREFIX: 'fluency-mirror',
      },
      bundling: {
        minify: true,
        sourceMap: false,
        format: OutputFormat.ESM,
        target: 'node22',
        externalModules: [],
        forceDockerBundling: false,
        banner:
          "import { createRequire as __fmCreateRequire } from 'module'; const require = __fmCreateRequire(import.meta.url);",
      },
    });

    table.grantReadWriteData(apiFn);
    mediaBucket.grantReadWrite(apiFn);
    webBucket.grantRead(apiFn);

    apiFn.addToRolePolicy(
      new iam.PolicyStatement({
        actions: ['bedrock:InvokeModel'],
        resources: [
          'arn:aws:bedrock:*::foundation-model/amazon.nova-*',
          `arn:aws:bedrock:*:${this.account}:inference-profile/*`,
        ],
      })
    );

    apiFn.addToRolePolicy(
      new iam.PolicyStatement({
        actions: ['polly:SynthesizeSpeech'],
        resources: ['*'],
      })
    );

    apiFn.addToRolePolicy(
      new iam.PolicyStatement({
        actions: ['textract:DetectDocumentText'],
        resources: ['*'],
      })
    );

    apiFn.addToRolePolicy(
      new iam.PolicyStatement({
        actions: ['transcribe:CreateVocabulary', 'transcribe:UpdateVocabulary', 'transcribe:GetVocabulary'],
        resources: [`arn:aws:transcribe:${transcribeRegion}:${this.account}:vocabulary/*`],
      })
    );

    // 5. Amazon API Gateway HTTP API
    const httpApi = new apigwv2.HttpApi(this, 'HttpApi', {
      apiName: 'FluencyMirrorHttpApi',
      corsPreflight: {
        allowOrigins: ['*'],
        allowMethods: [apigwv2.CorsHttpMethod.GET, apigwv2.CorsHttpMethod.POST, apigwv2.CorsHttpMethod.OPTIONS],
        allowHeaders: ['Content-Type', 'Authorization'],
      },
    });

    const lambdaIntegration = new HttpLambdaIntegration('LambdaIntegration', apiFn);
    httpApi.addRoutes({
      path: '/api/{proxy+}',
      methods: [apigwv2.HttpMethod.GET, apigwv2.HttpMethod.POST],
      integration: lambdaIntegration,
    });
    if (skipCloudFront) {
      const s3StaticIntegration = new HttpUrlIntegration(
        'S3StaticIntegration',
        `https://${webBucket.bucketRegionalDomainName}`,
        {
          method: apigwv2.HttpMethod.GET,
          parameterMapping: new apigwv2.ParameterMapping().overwritePath(apigwv2.MappingValue.requestPath()),
        }
      );
      for (const staticPath of ['/assets/{proxy+}', '/aws-config.json', '/pcm-worklet.js', '/credits.html']) {
        httpApi.addRoutes({
          path: staticPath,
          methods: [apigwv2.HttpMethod.GET],
          integration: s3StaticIntegration,
        });
      }
    }
    httpApi.addRoutes({
      path: '/',
      methods: [apigwv2.HttpMethod.GET],
      integration: lambdaIntegration,
    });
    httpApi.addRoutes({
      path: '/{proxy+}',
      methods: [apigwv2.HttpMethod.GET],
      integration: lambdaIntegration,
    });

    // 6. Optional Amazon CloudFront Distribution (OAC + same-origin /api/* proxy; skippable via -c skipCloudFront=true while AWS Support verifies CloudFront)
    let distribution: cloudfront.Distribution | undefined;
    if (!skipCloudFront) {
      const apiOriginDomain = cdk.Fn.select(2, cdk.Fn.split('/', httpApi.apiEndpoint));
      const apiOrigin = new origins.HttpOrigin(apiOriginDomain, {
        protocolPolicy: cloudfront.OriginProtocolPolicy.HTTPS_ONLY,
      });

      distribution = new cloudfront.Distribution(this, 'WebDistribution', {
        defaultRootObject: 'index.html',
        priceClass: cloudfront.PriceClass.PRICE_CLASS_200,
        defaultBehavior: {
          origin: origins.S3BucketOrigin.withOriginAccessControl(webBucket),
          viewerProtocolPolicy: cloudfront.ViewerProtocolPolicy.REDIRECT_TO_HTTPS,
          cachePolicy: cloudfront.CachePolicy.CACHING_OPTIMIZED,
        },
        additionalBehaviors: {
          '/api/*': {
            origin: apiOrigin,
            viewerProtocolPolicy: cloudfront.ViewerProtocolPolicy.HTTPS_ONLY,
            allowedMethods: cloudfront.AllowedMethods.ALLOW_ALL,
            cachePolicy: cloudfront.CachePolicy.CACHING_DISABLED,
            originRequestPolicy: cloudfront.OriginRequestPolicy.ALL_VIEWER_EXCEPT_HOST_HEADER,
          },
          '/aws-config.json': {
            origin: origins.S3BucketOrigin.withOriginAccessControl(webBucket),
            viewerProtocolPolicy: cloudfront.ViewerProtocolPolicy.HTTPS_ONLY,
            cachePolicy: cloudfront.CachePolicy.CACHING_DISABLED,
          },
        },
        errorResponses: [
          {
            httpStatus: 403,
            responseHttpStatus: 200,
            responsePagePath: '/index.html',
            ttl: cdk.Duration.minutes(1),
          },
          {
            httpStatus: 404,
            responseHttpStatus: 200,
            responsePagePath: '/index.html',
            ttl: cdk.Duration.minutes(1),
          },
        ],
      });
    }

    // Deploy Vite dist/ and dynamically emit /aws-config.json so Cognito & Regions work with zero hardcoding
    new s3deploy.BucketDeployment(this, 'DeployFrontend', {
      sources: [
        s3deploy.Source.asset(path.join(projectRoot, 'dist')),
        s3deploy.Source.jsonData('aws-config.json', {
          region: this.region,
          transcribeRegion,
          identityPoolId: identityPool.ref,
          userPoolId: userPool.userPoolId,
          userPoolClientId: userPoolClient.userPoolClientId,
          s3Configured: true,
          ddbConfigured: true,
          defaultBedrockModel: 'nova-2-lite',
          defaultPollyVoice: 'Kajal',
        }),
      ],
      destinationBucket: webBucket,
      ...(distribution ? { distribution, distributionPaths: ['/*'] } : {}),
      memoryLimit: 512,
    });

    // Stack Outputs
    new cdk.CfnOutput(this, 'LiveAppUrl', {
      value: distribution ? `https://${distribution.distributionDomainName}` : httpApi.apiEndpoint,
    });
    if (distribution) {
      new cdk.CfnOutput(this, 'CloudFrontUrl', {
        value: `https://${distribution.distributionDomainName}`,
      });
    }
    new cdk.CfnOutput(this, 'ApiEndpoint', {
      value: httpApi.apiEndpoint,
    });
    new cdk.CfnOutput(this, 'IdentityPoolId', {
      value: identityPool.ref,
    });
    new cdk.CfnOutput(this, 'UserPoolId', {
      value: userPool.userPoolId,
    });
    new cdk.CfnOutput(this, 'UserPoolClientId', {
      value: userPoolClient.userPoolClientId,
    });
    new cdk.CfnOutput(this, 'DynamoTableName', {
      value: table.tableName,
    });
    new cdk.CfnOutput(this, 'MediaBucketName', {
      value: mediaBucket.bucketName,
    });
  }
}
