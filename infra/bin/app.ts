import * as cdk from 'aws-cdk-lib';
import { FluencyMirrorStack } from '../lib/fluency-mirror-stack.js';

const app = new cdk.App();

new FluencyMirrorStack(app, 'FluencyMirrorAwsStack', {
  env: {
    account: process.env.CDK_DEFAULT_ACCOUNT,
    region: process.env.CDK_DEFAULT_REGION || 'ap-south-1',
  },
  description: 'Fluency Mirror AWS-native serverless stack for Techfest Campus to Cloud',
});
