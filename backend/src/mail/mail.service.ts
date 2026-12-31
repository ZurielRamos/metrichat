import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as nodemailer from 'nodemailer';

@Injectable()
export class MailService {
  private readonly logger = new Logger(MailService.name);
  private transporter: nodemailer.Transporter;

  constructor(private readonly configService: ConfigService) {
    this.transporter = nodemailer.createTransport({
      host: this.configService.get('SMTP_HOST', 'smtp.gmail.com'),
      port: this.configService.get<number>('SMTP_PORT', 465),
      secure: this.configService.get('SMTP_SECURE', 'true') === 'true',
      auth: {
        user: this.configService.get('SMTP_USER'),
        pass: this.configService.get('SMTP_PASS'),
      },
    });
  }

  /** Logo blanco con fondo transparente (para el encabezado morado), servido por el frontend desde /logo-dark.png. */
  private get logoUrl(): string {
    const base = String(this.configService.get('FRONTEND_URL', 'http://localhost:5173')).replace(/\/+$/, '');
    return `${base}/logo-dark.png`;
  }

  private get from(): string {
    const name = this.configService.get('SMTP_FROM_NAME', 'Metri.chat');
    const email = this.configService.get('SMTP_FROM_EMAIL', 'notificaciones@metri.chat');
    return `"${name}" <${email}>`;
  }

  /**
   * Envío transaccional genérico (texto plano y/o HTML) a cualquier dirección,
   * usando el SMTP global. Pensado para correos simples como el OTP del curso.
   */
  async sendRaw(params: {
    to: string;
    subject: string;
    text?: string;
    html?: string;
    replyTo?: string;
  }): Promise<void> {
    await this.transporter.sendMail({
      from: this.from,
      to: params.to,
      subject: params.subject,
      text: params.text,
      html: params.html,
      replyTo: params.replyTo,
    });
    this.logger.log(`Transactional email sent to ${params.to}`);
  }

  async sendInvitation(params: {
    to: string;
    name: string;
    tenantName: string;
    role: string;
    setupUrl: string;
  }): Promise<void> {
    const { to, name, tenantName, role, setupUrl } = params;

    const html = `
      <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 600px; margin: 0 auto; padding: 0;">
        <!-- Header -->
        <div style="background: #454898; padding: 24px 32px; border-radius: 12px 12px 0 0;">
          <img src="${this.logoUrl}" alt="Metri.chat" style="height: 28px;" />
        </div>
        
        <!-- Body -->
        <div style="background: #ffffff; padding: 32px; border: 1px solid #e5e7eb; border-top: none; border-radius: 0 0 12px 12px;">
          <h2 style="color: #1a1a1a; margin: 0 0 16px 0; font-size: 20px;">¡Te han invitado!</h2>
          <p style="color: #4b5563; font-size: 14px; line-height: 1.6; margin: 0 0 8px 0;">
            Hola <strong>${name}</strong>,
          </p>
          <p style="color: #4b5563; font-size: 14px; line-height: 1.6; margin: 0 0 24px 0;">
            Has sido invitado como <strong>${role === 'owner' ? 'Propietario' : role === 'admin' ? 'Administrador' : role === 'viewer' ? 'Visualizador' : 'Agente'}</strong> 
            a la cuenta <strong>${tenantName}</strong> en Metri.chat.
          </p>
          
          <p style="color: #4b5563; font-size: 14px; line-height: 1.6; margin: 0 0 16px 0;">
            Para completar tu registro, establece tu contraseña haciendo clic en el siguiente botón:
          </p>
          
          <a href="${setupUrl}" style="display: inline-block; background: #454898; color: white; text-decoration: none; padding: 14px 28px; border-radius: 8px; font-size: 14px; font-weight: 600; margin: 8px 0 24px 0;">
            Establecer contraseña
          </a>
          
          <p style="color: #9ca3af; font-size: 12px; margin: 24px 0 0 0; padding-top: 16px; border-top: 1px solid #f3f4f6;">
            Este enlace expira en 48 horas. Si no solicitaste esta invitación, puedes ignorar este correo.
          </p>
        </div>
      </div>
    `;

    try {
      await this.transporter.sendMail({
        from: this.from,
        to,
        subject: `Te han invitado a ${tenantName} en Metri.chat`,
        html,
      });
      this.logger.log(`Invitation email sent to ${to}`);
    } catch (err) {
      this.logger.error(`Failed to send invitation email to ${to}:`, err);
      throw err;
    }
  }

  async sendTenantAccess(params: {
    to: string;
    name: string;
    tenantName: string;
    role: string;
    loginUrl: string;
  }): Promise<void> {
    const { to, name, tenantName, role, loginUrl } = params;

    const html = `
      <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 600px; margin: 0 auto; padding: 0;">
        <!-- Header -->
        <div style="background: #454898; padding: 24px 32px; border-radius: 12px 12px 0 0;">
          <img src="${this.logoUrl}" alt="Metri.chat" style="height: 28px;" />
        </div>
        
        <!-- Body -->
        <div style="background: #ffffff; padding: 32px; border: 1px solid #e5e7eb; border-top: none; border-radius: 0 0 12px 12px;">
          <h2 style="color: #1a1a1a; margin: 0 0 16px 0; font-size: 20px;">Tienes acceso a una nueva cuenta</h2>
          <p style="color: #4b5563; font-size: 14px; line-height: 1.6; margin: 0 0 8px 0;">
            Hola <strong>${name}</strong>,
          </p>
          <p style="color: #4b5563; font-size: 14px; line-height: 1.6; margin: 0 0 24px 0;">
            Se te ha otorgado acceso como <strong>${role === 'owner' ? 'Propietario' : role === 'admin' ? 'Administrador' : role === 'viewer' ? 'Visualizador' : 'Agente'}</strong> 
            a la cuenta <strong>${tenantName}</strong> en Metri.chat.
          </p>
          
          <div style="background: #f9fafb; border: 1px solid #e5e7eb; border-radius: 8px; padding: 16px; margin: 0 0 24px 0;">
            <table style="width: 100%; border-collapse: collapse;">
              <tr>
                <td style="padding: 4px 0; color: #6b7280; font-size: 13px;">Cuenta:</td>
                <td style="padding: 4px 0; color: #1f2937; font-size: 13px; font-weight: 600; text-align: right;">${tenantName}</td>
              </tr>
              <tr>
                <td style="padding: 4px 0; color: #6b7280; font-size: 13px;">Rol:</td>
                <td style="padding: 4px 0; color: #1f2937; font-size: 13px; font-weight: 600; text-align: right;">${role === 'owner' ? 'Propietario' : role === 'admin' ? 'Administrador' : role === 'viewer' ? 'Visualizador' : 'Agente'}</td>
              </tr>
            </table>
          </div>
          
          <p style="color: #4b5563; font-size: 14px; line-height: 1.6; margin: 0 0 16px 0;">
            Inicia sesión para aceptar la invitación y acceder a la cuenta:
          </p>
          
          <a href="${loginUrl}" style="display: inline-block; background: #454898; color: white; text-decoration: none; padding: 14px 28px; border-radius: 8px; font-size: 14px; font-weight: 600; margin: 8px 0 24px 0;">
            Ir a Metri.chat
          </a>
          
          <p style="color: #9ca3af; font-size: 12px; margin: 24px 0 0 0; padding-top: 16px; border-top: 1px solid #f3f4f6;">
            Si no esperabas esta invitación, puedes ignorar este correo o rechazarla desde la plataforma.
          </p>
        </div>
      </div>
    `;

    try {
      await this.transporter.sendMail({
        from: this.from,
        to,
        subject: `Tienes acceso a ${tenantName} en Metri.chat`,
        html,
      });
      this.logger.log(`Access notification sent to ${to}`);
    } catch (err) {
      this.logger.error(`Failed to send access email to ${to}:`, err);
    }
  }

  /** Código de 6 dígitos para restablecer la contraseña desde la app móvil. */
  async sendPasswordResetCode(params: {
    to: string;
    name: string;
    code: string;
    expiresInMinutes: number;
  }): Promise<void> {
    const { to, name, code, expiresInMinutes } = params;
    const escape = (value: string) =>
      value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

    const html = `
      <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 600px; margin: 0 auto; padding: 0;">
        <div style="background: #454898; padding: 24px 32px; border-radius: 12px 12px 0 0;">
          <img src="${this.logoUrl}" alt="Metri.chat" style="height: 28px;" />
        </div>
        <div style="background: #ffffff; padding: 32px; border: 1px solid #e5e7eb; border-top: none; border-radius: 0 0 12px 12px;">
          <h2 style="color: #1a1a1a; margin: 0 0 16px 0; font-size: 20px;">Tu código de verificación</h2>
          <p style="color: #4b5563; font-size: 14px; line-height: 1.6; margin: 0 0 8px 0;">
            Hola <strong>${escape(name)}</strong>,
          </p>
          <p style="color: #4b5563; font-size: 14px; line-height: 1.6; margin: 0 0 24px 0;">
            Usa este código en la app de Metri.chat para restablecer tu contraseña:
          </p>
          <div style="background: #f3f4f6; border-radius: 8px; padding: 18px; text-align: center; margin: 0 0 24px 0;">
            <span style="font-family: 'SFMono-Regular', Menlo, Consolas, monospace; font-size: 32px; font-weight: 700; letter-spacing: 8px; color: #1a1a1a;">${code}</span>
          </div>
          <p style="color: #9ca3af; font-size: 12px; margin: 24px 0 0 0; padding-top: 16px; border-top: 1px solid #f3f4f6;">
            El código expira en ${expiresInMinutes} minutos. Si no solicitaste este cambio, ignora este correo: tu contraseña no cambiará.
          </p>
        </div>
      </div>
    `;

    try {
      await this.transporter.sendMail({
        from: this.from,
        to,
        subject: `${code} es tu código para restablecer la contraseña — Metri.chat`,
        text: `Tu código para restablecer la contraseña de Metri.chat es ${code}. Expira en ${expiresInMinutes} minutos. Si no lo solicitaste, ignora este correo.`,
        html,
      });
      this.logger.log(`Password reset code sent to ${to}`);
    } catch (err) {
      this.logger.error(`Failed to send password reset code to ${to}:`, err);
    }
  }

  /** Escapa texto para insertarlo en HTML. */
  private escapeHtml(value: string): string {
    return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  /**
   * Código de 6 dígitos para verificar el correo al registrarse (prueba gratis).
   * A diferencia de otros avisos, NO traga el error: si el correo no sale, el registro debe
   * decírselo a la persona en vez de dejarla esperando un código que nunca llega.
   */
  async sendSignupCode(params: { to: string; name: string; code: string; expiresInMinutes: number }): Promise<void> {
    const { to, name, code, expiresInMinutes } = params;
    const html = `
      <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 600px; margin: 0 auto; padding: 0;">
        <div style="background: #454898; padding: 24px 32px; border-radius: 12px 12px 0 0;">
          <img src="${this.logoUrl}" alt="Metri.chat" style="height: 28px;" />
        </div>
        <div style="background: #ffffff; padding: 32px; border: 1px solid #e5e7eb; border-top: none; border-radius: 0 0 12px 12px;">
          <h2 style="color: #1a1a1a; margin: 0 0 16px 0; font-size: 20px;">Confirma tu correo</h2>
          <p style="color: #4b5563; font-size: 14px; line-height: 1.6; margin: 0 0 8px 0;">
            Hola <strong>${this.escapeHtml(name)}</strong>,
          </p>
          <p style="color: #4b5563; font-size: 14px; line-height: 1.6; margin: 0 0 24px 0;">
            Escribe este código en Metri.chat para activar tu prueba gratis:
          </p>
          <div style="background: #f3f4f6; border-radius: 8px; padding: 18px; text-align: center; margin: 0 0 24px 0;">
            <span style="font-family: 'SFMono-Regular', Menlo, Consolas, monospace; font-size: 32px; font-weight: 700; letter-spacing: 8px; color: #1a1a1a;">${code}</span>
          </div>
          <p style="color: #9ca3af; font-size: 12px; margin: 24px 0 0 0; padding-top: 16px; border-top: 1px solid #f3f4f6;">
            El código expira en ${expiresInMinutes} minutos. Si no creaste una cuenta en Metri.chat, ignora este correo.
          </p>
        </div>
      </div>
    `;
    await this.transporter.sendMail({
      from: this.from,
      to,
      subject: `${code} es tu código de Metri.chat`,
      text: `Tu código para activar tu prueba gratis de Metri.chat es ${code}. Expira en ${expiresInMinutes} minutos. Si no creaste una cuenta, ignora este correo.`,
      html,
    });
    this.logger.log(`Signup code sent to ${to}`);
  }

  /**
   * Alguien intentó registrarse con un correo que ya tiene cuenta. En vez de decírselo a quien
   * escribe (eso permitiría averiguar qué correos están registrados), se le avisa al dueño del correo.
   */
  async sendSignupExistingAccount(params: { to: string; name: string; loginUrl: string }): Promise<void> {
    const { to, name, loginUrl } = params;
    const html = `
      <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 600px; margin: 0 auto; padding: 0;">
        <div style="background: #454898; padding: 24px 32px; border-radius: 12px 12px 0 0;">
          <img src="${this.logoUrl}" alt="Metri.chat" style="height: 28px;" />
        </div>
        <div style="background: #ffffff; padding: 32px; border: 1px solid #e5e7eb; border-top: none; border-radius: 0 0 12px 12px;">
          <h2 style="color: #1a1a1a; margin: 0 0 16px 0; font-size: 20px;">Ya tienes una cuenta</h2>
          <p style="color: #4b5563; font-size: 14px; line-height: 1.6; margin: 0 0 24px 0;">
            Hola <strong>${this.escapeHtml(name)}</strong>, alguien pidió crear una cuenta en Metri.chat con este correo, pero ya tienes una. Inicia sesión para continuar:
          </p>
          <a href="${loginUrl}" style="display: inline-block; background: #454898; color: #ffffff; text-decoration: none; padding: 12px 24px; border-radius: 8px; font-size: 14px; font-weight: 600;">Iniciar sesión</a>
          <p style="color: #9ca3af; font-size: 12px; margin: 24px 0 0 0; padding-top: 16px; border-top: 1px solid #f3f4f6;">
            Si olvidaste tu contraseña, puedes restablecerla desde la pantalla de inicio de sesión. Si no fuiste tú, ignora este correo.
          </p>
        </div>
      </div>
    `;
    try {
      await this.transporter.sendMail({
        from: this.from,
        to,
        subject: 'Ya tienes una cuenta en Metri.chat',
        text: `Alguien pidió crear una cuenta en Metri.chat con este correo, pero ya tienes una. Inicia sesión en ${loginUrl}.`,
        html,
      });
      this.logger.log(`Signup existing-account notice sent to ${to}`);
    } catch (err) {
      this.logger.error(`Failed to send existing-account notice to ${to}:`, err);
    }
  }

  /** Código de un solo uso de la verificación en dos pasos (lanza si no se pudo enviar). */
  async sendTwoFactorCode(params: { to: string; name: string; code: string; expiresInMinutes: number; purpose: 'login' | 'enroll' }): Promise<void> {
    const { to, name, code, expiresInMinutes, purpose } = params;
    const intro = purpose === 'login' ? 'Tu código para iniciar sesión en Metri.chat es:' : 'Tu código para activar el correo como método de verificación es:';
    const html = `
      <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 600px; margin: 0 auto; padding: 0;">
        <div style="background: #454898; padding: 24px 32px; border-radius: 12px 12px 0 0;">
          <img src="${this.logoUrl}" alt="Metri.chat" style="height: 28px;" />
        </div>
        <div style="background: #ffffff; padding: 32px; border: 1px solid #e5e7eb; border-top: none; border-radius: 0 0 12px 12px;">
          <p style="color: #4b5563; font-size: 14px; line-height: 1.6; margin: 0 0 16px 0;">Hola <strong>${this.escapeHtml(name)}</strong>, ${intro}</p>
          <p style="font-size: 32px; font-weight: 700; letter-spacing: 8px; color: #1a1a1a; margin: 0 0 16px 0;">${code}</p>
          <p style="color: #6b7280; font-size: 13px; margin: 0 0 8px 0;">Vence en ${expiresInMinutes} minutos. No lo compartas con nadie: el equipo de Metri.chat nunca te lo pedirá.</p>
          <p style="color: #b91c1c; font-size: 13px; margin: 0;">Si no intentaste entrar, alguien tiene tu contraseña: cámbiala de inmediato.</p>
        </div>
      </div>
    `;
    await this.transporter.sendMail({
      from: this.from,
      to,
      subject: `${code} es tu código de Metri.chat`,
      text: `${intro} ${code}. Vence en ${expiresInMinutes} minutos. Si no fuiste tú, cambia tu contraseña.`,
      html,
    });
    this.logger.log(`2FA code (${purpose}) sent to ${to}`);
  }

  /**
   * Aviso de seguridad: se activó, se reinició o se regeneraron los códigos de la verificación en dos
   * pasos. Si no fue la persona, debe reaccionar (alguien tiene su contraseña).
   */
  async sendTwoFactorNotice(params: {
    to: string;
    name: string;
    event: 'enabled' | 'reset' | 'recovery_regenerated' | 'recovery_used' | 'method_added' | 'method_removed' | 'method_changed';
    by?: string;
    /** Método afectado, p. ej. "Llave de acceso «YubiKey»" o "SMS (+57 ••• ••• 4567)". */
    method?: string;
  }): Promise<void> {
    const { to, name, event, by } = params;
    const method = this.escapeHtml(params.method ?? 'un método');
    const texts = {
      method_added: { subject: 'Agregaste un método de verificación', body: `Se agregó ${method} a la verificación en dos pasos de tu cuenta.` },
      method_removed: { subject: 'Quitaste un método de verificación', body: `Se quitó ${method} de la verificación en dos pasos de tu cuenta.` },
      method_changed: { subject: 'Cambió un método de verificación', body: `Se cambió ${method} en la verificación en dos pasos de tu cuenta.` },
      enabled: { subject: 'Activaste la verificación en dos pasos', body: 'Se activó la verificación en dos pasos en tu cuenta de Metri.chat.' },
      reset: { subject: 'Se reinició tu verificación en dos pasos', body: `${by ? this.escapeHtml(by) : 'Un administrador'} reinició la verificación en dos pasos de tu cuenta. La próxima vez que entres tendrás que configurarla de nuevo.` },
      recovery_regenerated: { subject: 'Nuevos códigos de recuperación', body: 'Se generaron nuevos códigos de recuperación para tu cuenta. Los anteriores ya no sirven.' },
      recovery_used: { subject: 'Se usó un código de recuperación', body: 'Alguien entró a tu cuenta con un código de recuperación de la verificación en dos pasos.' },
    }[event];
    const html = `
      <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 600px; margin: 0 auto; padding: 0;">
        <div style="background: #454898; padding: 24px 32px; border-radius: 12px 12px 0 0;">
          <img src="${this.logoUrl}" alt="Metri.chat" style="height: 28px;" />
        </div>
        <div style="background: #ffffff; padding: 32px; border: 1px solid #e5e7eb; border-top: none; border-radius: 0 0 12px 12px;">
          <h2 style="color: #1a1a1a; margin: 0 0 16px 0; font-size: 20px;">${texts.subject}</h2>
          <p style="color: #4b5563; font-size: 14px; line-height: 1.6; margin: 0 0 16px 0;">Hola <strong>${this.escapeHtml(name)}</strong>, ${texts.body}</p>
          <p style="color: #b91c1c; font-size: 13px; line-height: 1.6; margin: 0;">
            Si no fuiste tú, cambia tu contraseña de inmediato y avisa al owner de la plataforma.
          </p>
        </div>
      </div>
    `;
    try {
      await this.transporter.sendMail({ from: this.from, to, subject: `Seguridad: ${texts.subject}`, text: `${texts.subject}. Si no fuiste tú, cambia tu contraseña de inmediato.`, html });
      this.logger.log(`2FA notice (${event}) sent to ${to}`);
    } catch (err) {
      this.logger.error(`Failed to send 2FA notice to ${to}:`, err);
    }
  }

  async sendPasswordReset(params: {
    to: string;
    name: string;
    resetUrl: string;
  }): Promise<void> {
    const { to, name, resetUrl } = params;

    const html = `
      <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 600px; margin: 0 auto; padding: 0;">
        <div style="background: #454898; padding: 24px 32px; border-radius: 12px 12px 0 0;">
          <img src="${this.logoUrl}" alt="Metri.chat" style="height: 28px;" />
        </div>
        <div style="background: #ffffff; padding: 32px; border: 1px solid #e5e7eb; border-top: none; border-radius: 0 0 12px 12px;">
          <h2 style="color: #1a1a1a; margin: 0 0 16px 0; font-size: 20px;">Restablecer contraseña</h2>
          <p style="color: #4b5563; font-size: 14px; line-height: 1.6; margin: 0 0 8px 0;">
            Hola <strong>${name}</strong>,
          </p>
          <p style="color: #4b5563; font-size: 14px; line-height: 1.6; margin: 0 0 24px 0;">
            Recibimos una solicitud para restablecer la contraseña de tu cuenta en Metri.chat.
            Haz clic en el siguiente botón para crear una nueva contraseña:
          </p>
          <a href="${resetUrl}" style="display: inline-block; background: #454898; color: white; text-decoration: none; padding: 14px 28px; border-radius: 8px; font-size: 14px; font-weight: 600; margin: 8px 0 24px 0;">
            Restablecer contraseña
          </a>
          <p style="color: #9ca3af; font-size: 12px; margin: 24px 0 0 0; padding-top: 16px; border-top: 1px solid #f3f4f6;">
            Este enlace expira en 48 horas. Si no solicitaste este cambio, puedes ignorar este correo.
          </p>
        </div>
      </div>
    `;

    try {
      await this.transporter.sendMail({
        from: this.from,
        to,
        subject: 'Restablecer contraseña — Metri.chat',
        html,
      });
      this.logger.log(`Password reset email sent to ${to}`);
    } catch (err) {
      this.logger.error(`Failed to send password reset email to ${to}:`, err);
    }
  }
}
