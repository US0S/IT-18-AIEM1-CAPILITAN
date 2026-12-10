import { Body, Controller, Patch, Post, Req } from '@nestjs/common';
import { Request } from 'express';
import { AuthService } from './auth.service';
import { LoginDto } from './dto/login.dto';
import { RegisterDto } from './dto/register.dto';
import { ChangePasswordDto } from './dto/change-password.dto';
import { DeactivateSelfDto } from './dto/deactivate-self.dto';
import { Public } from './public.decorator';

type AuthenticatedRequest = Request & { user: { id: number } };

@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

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
