import { Injectable } from '@nestjs/common';
import { createHash, randomInt } from 'node:crypto';

export type OtpRiskAction =
  | 'ACCOUNT_WITHDRAWAL'
  | 'VAULT_WITHDRAWAL'
  | 'GROUP_WITHDRAWAL';

@Injectable()
export class OtpPolicyService {
  getRiskPolicy(action: OtpRiskAction, amount: number) {
    if (action === 'ACCOUNT_WITHDRAWAL') {
      return {
        action,
        otpRequired: true,
        reason:
          'OTP required because funds are being withdrawn outside NexusBank.',
      };
    }
    return {
      action,
      otpRequired: amount > 5000,
      reason:
        amount > 5000
          ? 'OTP required for withdrawals above PHP 5,000.00.'
          : 'This withdrawal is below the OTP threshold.',
    };
  }

  generateSixDigitOtp() {
    return String(randomInt(100000, 1000000));
  }

  hashOtp(userId: number, action: OtpRiskAction, otp: string, payload: string) {
    return createHash('sha256')
      .update(`${userId}:${action}:${payload}:${otp}`)
      .digest('hex');
  }
}
