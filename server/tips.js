import { Environment, SignedDataVerifier, VerificationException, VerificationStatus } from '@apple/app-store-server-library';
import { APP_ID } from './apple.js';

const APP_STORE_ID = 6854620500;
const PRODUCTS = ['small', 'medium', 'large'].map((size) => `${APP_ID}.tip.${size}`);

// "Apple Root CA - G3" from https://www.apple.com/certificateauthority/, valid until 30 April 2039.
// SHA-256: 63343abfb89a6a03ebb57e9b3f5fa7be7c4f5c756f3017b3a8c488c3653e9179
const APPLE_ROOT = Buffer.from('MIICQzCCAcmgAwIBAgIILcX8iNLFS5UwCgYIKoZIzj0EAwMwZzEbMBkGA1UEAwwSQXBwbGUgUm9vdCBDQSAtIEczMSYwJAYDVQQLDB1BcHBsZSBDZXJ0aWZpY2F0aW9uIEF1dGhvcml0eTETMBEGA1UECgwKQXBwbGUgSW5jLjELMAkGA1UEBhMCVVMwHhcNMTQwNDMwMTgxOTA2WhcNMzkwNDMwMTgxOTA2WjBnMRswGQYDVQQDDBJBcHBsZSBSb290IENBIC0gRzMxJjAkBgNVBAsMHUFwcGxlIENlcnRpZmljYXRpb24gQXV0aG9yaXR5MRMwEQYDVQQKDApBcHBsZSBJbmMuMQswCQYDVQQGEwJVUzB2MBAGByqGSM49AgEGBSuBBAAiA2IABJjpLz1AcqTtkyJygRMc3RCV8cWjTnHcFBbZDuWmBSp3ZHtfTjjTuxxEtX/1H7YyYl3J6YRbTzBPEVoA/VhYDKX1DyxNB0cTddqXl5dvMVztK517IDvYuVTZXpmkOlEKMaNCMEAwHQYDVR0OBBYEFLuw3qFYM4iapIqZ3r6966/ayySrMA8GA1UdEwEB/wQFMAMBAf8wDgYDVR0PAQH/BAQDAgEGMAoGCCqGSM49BAMDA2gAMGUCMQCD6cHEFl4aXTQY2e3v9GwOAEZLuN+yRhHFD/3meoyhpmvOwgPUnPWTxnS4at+qIxUCMG1mihDK1A3UT82NQz60imOlM27jbdoXt2QfyFMm+YhidDkLF1vLUagM6BgD56KyKA==', 'base64');

/** Returns the tip that Apple signed, or null if this is not a real tip for Nadrah. */
export async function readTip(signedTransaction, root = APPLE_ROOT) {
  // Sandbox is Apple's test shop. Our own tests and Apple's reviewers buy there.
  for (const environment of [Environment.PRODUCTION, Environment.SANDBOX]) {
    try {
      const tip = await new SignedDataVerifier([root], false, environment, APP_ID, APP_STORE_ID).verifyAndDecodeTransaction(signedTransaction);
      const right = PRODUCTS.includes(tip.productId) && tip.type === 'Consumable' && tip.transactionId && tip.purchaseDate && !tip.revocationDate;
      return right ? tip : null;
    } catch (error) {
      if (!(error instanceof VerificationException)) throw error;
      if (error.status !== VerificationStatus.INVALID_ENVIRONMENT) return null;
    }
  }
  return null;
}
