import { BedrockRuntimeClient } from '@aws-sdk/client-bedrock-runtime';
import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import { PollyClient } from '@aws-sdk/client-polly';
import { S3Client } from '@aws-sdk/client-s3';
import { TextractClient } from '@aws-sdk/client-textract';
import { TranscribeClient } from '@aws-sdk/client-transcribe';
import { DynamoDBDocumentClient } from '@aws-sdk/lib-dynamodb';

export const AWS_REGION = process.env.AWS_REGION || process.env.AWS_DEFAULT_REGION || 'ap-south-1';
export const AWS_TRANSCRIBE_REGION = process.env.AWS_TRANSCRIBE_REGION || 'ap-southeast-1';

// Initialize SDK v3 clients outside handlers for Lambda container reuse.
export const bedrockRuntimeClient = new BedrockRuntimeClient({
  region: AWS_REGION,
  maxAttempts: 5,
  retryMode: 'adaptive',
});

export const pollyClient = new PollyClient({
  region: AWS_REGION,
  maxAttempts: 3,
});

export const textractClient = new TextractClient({
  region: AWS_REGION,
  maxAttempts: 3,
});

export const transcribeClient = new TranscribeClient({
  region: AWS_TRANSCRIBE_REGION,
  maxAttempts: 3,
});

export const s3Client = new S3Client({
  region: AWS_REGION,
  maxAttempts: 3,
});

const rawDynamoClient = new DynamoDBClient({
  region: AWS_REGION,
  maxAttempts: 3,
});

export const dynamoDocClient = DynamoDBDocumentClient.from(rawDynamoClient, {
  marshallOptions: {
    removeUndefinedValues: true,
    convertEmptyValues: false,
  },
});
