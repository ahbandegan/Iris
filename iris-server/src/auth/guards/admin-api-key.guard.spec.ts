import { UnauthorizedException, type ExecutionContext } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AdminApiKeyGuard } from './admin-api-key.guard';

describe('AdminApiKeyGuard', () => {
  const createContext = (headers: Record<string, string | string[]>) =>
    ({
      switchToHttp: () => ({
        getRequest: () => ({ headers }),
      }),
    }) as unknown as ExecutionContext;

  it('allows request when x-api-key matches ADMIN_API_KEY', () => {
    const configService = {
      get: jest.fn().mockReturnValue('super-secret-key'),
    } as unknown as ConfigService;

    const guard = new AdminApiKeyGuard(configService);
    expect(guard.canActivate(createContext({ 'x-api-key': 'super-secret-key' }))).toBe(
      true,
    );
  });

  it('throws UnauthorizedException when header is missing or mismatched', () => {
    const configService = {
      get: jest.fn().mockReturnValue('super-secret-key'),
    } as unknown as ConfigService;

    const guard = new AdminApiKeyGuard(configService);
    expect(() => guard.canActivate(createContext({}))).toThrow(
      UnauthorizedException,
    );
    expect(() =>
      guard.canActivate(createContext({ 'x-api-key': 'wrong-key' })),
    ).toThrow(UnauthorizedException);
  });

  it('fails closed when ADMIN_API_KEY is not configured', () => {
    const configService = {
      get: jest.fn().mockReturnValue(undefined),
    } as unknown as ConfigService;

    const guard = new AdminApiKeyGuard(configService);
    expect(() =>
      guard.canActivate(createContext({ 'x-api-key': 'anything' })),
    ).toThrow(UnauthorizedException);
  });
});
