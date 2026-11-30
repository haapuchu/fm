import { CognitoIdentityClient } from '@aws-sdk/client-cognito-identity';
import {
  CognitoIdentityProviderClient,
  ConfirmSignUpCommand,
  InitiateAuthCommand,
  SignUpCommand,
} from '@aws-sdk/client-cognito-identity-provider';
import { fromCognitoIdentityPool } from '@aws-sdk/credential-provider-cognito-identity';

const AUTH_STORAGE_KEY = 'fm_aws_auth_v1';
const GUEST_ID_STORAGE_KEY = 'fm_aws_guest_id_v1';

let cachedConfig = null;

export async function loadAwsRuntimeConfig() {
  if (cachedConfig) return cachedConfig;

  const sources = ['/aws-config.json', '/api/config'];
  for (const url of sources) {
    try {
      const res = await fetch(url, { cache: 'no-store' });
      if (!res.ok) continue;
      const data = await res.json();
      if (data && data.region) {
        cachedConfig = data;
        return cachedConfig;
      }
    } catch {
      // try next config source
    }
  }

  cachedConfig = {
    region: 'ap-south-1',
    transcribeRegion: 'ap-southeast-1',
    identityPoolId: '',
    userPoolId: '',
    userPoolClientId: '',
    s3Configured: false,
    ddbConfigured: false,
    defaultBedrockModel: 'nova-2-lite',
    defaultPollyVoice: 'Kajal',
  };
  return cachedConfig;
}

export function getOrCreateGuestUserId() {
  try {
    const existing = localStorage.getItem(GUEST_ID_STORAGE_KEY);
    if (existing) return existing;
    const created = `guest-${Math.random().toString(36).slice(2, 10)}`;
    localStorage.setItem(GUEST_ID_STORAGE_KEY, created);
    return created;
  } catch {
    return 'guest-browser';
  }
}

export function loadStoredCognitoSession() {
  try {
    const raw = localStorage.getItem(AUTH_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (parsed?.expiresAt && Date.now() > parsed.expiresAt) {
      localStorage.removeItem(AUTH_STORAGE_KEY);
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function saveStoredCognitoSession(session) {
  try {
    if (!session) {
      localStorage.removeItem(AUTH_STORAGE_KEY);
      return;
    }
    localStorage.setItem(AUTH_STORAGE_KEY, JSON.stringify(session));
  } catch {
    // ignore storage errors
  }
}

export function parseJwtClaims(token = '') {
  try {
    const part = token.split('.')[1];
    if (!part) return null;
    const normalized = part.replace(/-/g, '+').replace(/_/g, '/');
    const json = decodeURIComponent(
      atob(normalized)
        .split('')
        .map((c) => `%${(`00${c.charCodeAt(0).toString(16)}`).slice(-2)}`)
        .join('')
    );
    return JSON.parse(json);
  } catch {
    return null;
  }
}

export async function signUpCognitoStudent({ email, password }) {
  const cfg = await loadAwsRuntimeConfig();
  if (!cfg.userPoolClientId) {
    throw new Error('Amazon Cognito User Pool is not deployed yet.');
  }
  const client = new CognitoIdentityProviderClient({ region: cfg.region });
  const res = await client.send(
    new SignUpCommand({
      ClientId: cfg.userPoolClientId,
      Username: email.trim(),
      Password: password,
      UserAttributes: [{ Name: 'email', Value: email.trim() }],
    })
  );
  return {
    userConfirmed: Boolean(res.UserConfirmed),
    userSub: res.UserSub || '',
  };
}

export async function confirmCognitoStudent({ email, code }) {
  const cfg = await loadAwsRuntimeConfig();
  if (!cfg.userPoolClientId) {
    throw new Error('Amazon Cognito User Pool is not deployed yet.');
  }
  const client = new CognitoIdentityProviderClient({ region: cfg.region });
  await client.send(
    new ConfirmSignUpCommand({
      ClientId: cfg.userPoolClientId,
      Username: email.trim(),
      ConfirmationCode: code.trim(),
    })
  );
  return true;
}

export async function signInCognitoStudent({ email, password }) {
  const cfg = await loadAwsRuntimeConfig();
  if (!cfg.userPoolClientId) {
    throw new Error('Amazon Cognito User Pool is not deployed yet.');
  }
  const client = new CognitoIdentityProviderClient({ region: cfg.region });
  const res = await client.send(
    new InitiateAuthCommand({
      AuthFlow: 'USER_PASSWORD_AUTH',
      ClientId: cfg.userPoolClientId,
      AuthParameters: {
        USERNAME: email.trim(),
        PASSWORD: password,
      },
    })
  );
  const auth = res.AuthenticationResult;
  if (!auth?.IdToken) {
    throw new Error('Amazon Cognito did not return an ID token.');
  }
  const claims = parseJwtClaims(auth.IdToken);
  const session = {
    email: claims?.email || email.trim(),
    sub: claims?.sub || email.trim(),
    idToken: auth.IdToken,
    accessToken: auth.AccessToken || '',
    expiresAt: Date.now() + (Number(auth.ExpiresIn || 3600) - 60) * 1000,
  };
  saveStoredCognitoSession(session);
  return session;
}

export function getTranscribeCredentialsProvider(cfg, cognitoSession) {
  if (!cfg?.identityPoolId) return null;

  const logins =
    cognitoSession?.idToken && cfg.userPoolId
      ? {
          [`cognito-idp.${cfg.region}.amazonaws.com/${cfg.userPoolId}`]: cognitoSession.idToken,
        }
      : undefined;

  return fromCognitoIdentityPool({
    client: new CognitoIdentityClient({ region: cfg.region }),
    identityPoolId: cfg.identityPoolId,
    ...(logins ? { logins } : {}),
  });
}
