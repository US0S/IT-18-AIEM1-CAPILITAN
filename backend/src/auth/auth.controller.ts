import { Body, Controller, Get, Patch, Post, Req } from '@nestjs/common';
import { Request } from 'express';
import { AuthService } from './auth.service';
import { LoginDto } from './dto/login.dto';
import { RegisterDto } from './dto/register.dto';
import { ChangePasswordDto } from './dto/change-password.dto';
import { DeactivateSelfDto } from './dto/deactivate-self.dto';
import { Public } from './public.decorator';
import { ForgotPasswordDto } from './dto/forgot-password.dto';
import { ResetPasswordDto } from './dto/reset-password.dto';
import { LoginOtpDto, VerifyLoginOtpDto } from './dto/login-otp.dto';

type AuthenticatedRequest = Request & { user: { id: number } };

@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @Get('me')
  me(@Req() request: AuthenticatedRequest) {
    return this.authService.getMe(request.user.id);
  }

  @Public()
  @Post('forgot-password')
  forgotPassword(@Body() body: ForgotPasswordDto) {
    return this.authService.forgotPassword(body);
  }

  @Public()
  @Post('reset-password')
  resetPassword(@Body() body: ResetPasswordDto) {
    return this.authService.resetPassword(body);
  }

  @Public()
  @Post('register')
  register(@Body() body: RegisterDto) {
    return this.authService.register(body);
  }

  @Public()
  @Post('login')
  login(@Body() body: LoginDto) {
    return this.authService.login(body);
  }

  @Public()
  @Post('login/otp')
  requestLoginOtp(@Body() body: LoginOtpDto) {
    return this.authService.requestLoginOtp(body);
  }

  @Public()
  @Post('login/verify')
  verifyLoginOtp(@Body() body: VerifyLoginOtpDto) {
    return this.authService.verifyLoginOtp(body);
  }

  @Post('deactivate-self')
  deactivateSelf(
    @Body() body: DeactivateSelfDto,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.authService.deactivateSelf(
      request.user.id,
      body.currentPassword,
      request.headers.authorization,
    );
  }

  @Public()
  @Post('reactivate-self')
  reactivateSelf(@Body() body: LoginDto) {
    return this.authService.reactivateSelf(body);
  }

  @Post('logout')
  logout(@Req() request: AuthenticatedRequest) {
    return this.authService.logout(
      request.user.id,
      request.headers.authorization,
    );
  }

  @Patch('change-password')
  changePassword(
    @Body() body: ChangePasswordDto,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.authService.changePassword(request.user.id, body);
  }
}
