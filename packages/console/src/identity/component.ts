import type { ComlinoComponentDefinition } from '@comlino/core/runtime'
import type { ConfigService } from '@comlino/core/config'
import type { EventBus } from '@comlino/core/events'
import type { SecurityService } from '@comlino/core/security'
import type { AuditService } from '../audit/service/audit.service.js'
import { IdentityService } from './service/identity.service.js'
import { OtpService } from './service/otp.service.js'
import type { TenantService } from '../tenant/service/tenant.service.js'
import { getDb } from '../shared/component-dependencies.js'
import type { ConsoleComponentOptions } from '../component.js'
import type { ResolvedConsoleCapabilities } from '../capabilities.js'

declare module 'cordis' {
  interface Context {
    identity: IdentityService
    identityOtp: OtpService
  }
}

export function createIdentityComponent(options: ConsoleComponentOptions, capabilities: ResolvedConsoleCapabilities): ComlinoComponentDefinition {
  return {
    id: 'console.identity',
    provides: ['identity', 'identityOtp'],
    inject: [
      'config',
      'database',
      'security',
      'audit',
      'domainEvents',
      'tenants',
      ...(capabilities.tenantProfile ? ['tenantProfiles'] : [])
    ],
    apply(ctx) {
      const config = ctx.get('config') as ConfigService
      const audit = ctx.get('audit') as AuditService
      const security = ctx.get('security') as SecurityService
      const tenants = ctx.get('tenants') as TenantService
      const otpConfig = config.config.security?.otp
      const otp = new OtpService(
        {
          applicationId: options.applicationId,
          realm: options.realm,
          ...(otpConfig?.ttlSeconds !== undefined ? { ttlMs: otpConfig.ttlSeconds * 1000 } : {}),
          ...(otpConfig?.resendIntervalSeconds !== undefined
            ? { resendIntervalMs: otpConfig.resendIntervalSeconds * 1000 }
            : {}),
          ...(otpConfig?.maxAttempts !== undefined ? { maxAttempts: otpConfig.maxAttempts } : {}),
          ...(otpConfig?.codeFormat !== undefined ? { codeFormat: otpConfig.codeFormat } : {}),
          ...(otpConfig?.codeFormats !== undefined ? { codeFormats: otpConfig.codeFormats } : {}),
          onDeliveryError: (error) => {
            console.warn('[identity.otp.send] delivery failed', error)
          }
        },
        getDb(ctx),
        security.tokens,
        ctx.get('domainEvents') as EventBus
      )
      const disposeOtp = ctx.provide('identityOtp', otp)
      const identity = new IdentityService(
        {
          applicationId: options.applicationId,
          realm: options.realm,
          entities: options.entities.identity,
          passwords: security.passwords,
          tokens: security.tokens,
          verificationEnabled: otpConfig?.enabled === true,
          ...(config.config.security?.cookie?.names !== undefined
            ? { cookieNames: config.config.security.cookie.names }
            : {}),
          onUserReady: async (user) => {
            const provisioned = await tenants.provisionUser({
              userId: user.id,
              displayName: user.displayName,
              mode: capabilities.tenantMode,
              fixed: options.tenant
            })
            const profileMode = capabilities.tenantMode === 'personal' || capabilities.tenantMode === 'single'
            if (capabilities.tenantProfile && profileMode && provisioned.tenantId) {
              const profiles = ctx.get('tenantProfiles') as
                | { ensure(tenantId: string, input: { displayName?: string }): Promise<unknown> }
                | undefined
              await profiles?.ensure(provisioned.tenantId, { displayName: user.displayName })
            }
          },
          onAudit: async (event) => {
            if (event.action === 'LOGIN' || event.action === 'LOGIN_FAILED' || event.action === 'LOGOUT') {
              await audit.recordLogin({
                userId: event.userId,
                username: event.username,
                success: event.success,
                code: event.code,
                ip: event.ip,
                userAgent: event.userAgent
              })
            } else if (event.action === 'PASSWORD_RESET') {
              await audit.record({
                actorId: event.actorId ?? event.userId ?? 'anonymous',
                action: event.action,
                resource: 'identity.auth',
                ...(event.targetId !== undefined ? { targetId: event.targetId } : {}),
                scopeKey: 'system',
                code: event.code,
                success: event.success
              })
            } else {
              await audit.record({
                actorId: event.actorId ?? event.userId ?? 'anonymous',
                action: event.action,
                resource: 'identity.auth',
                scopeKey: 'system',
                code: event.code,
                success: event.success
              })
            }
          }
        },
        getDb(ctx)
      )
      const disposeIdentity = ctx.provide('identity', identity)
      return () => {
        disposeIdentity()
        disposeOtp()
      }
    }
  }
}
