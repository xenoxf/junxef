import { Injectable } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import nodemailer from "nodemailer";

@Injectable()
export class MailerService {
  constructor(private readonly config: ConfigService) {}

  get configured(): boolean {
    return Boolean(this.config.get<string | null>("auth.smtpUrl"));
  }

  async sendPasswordReset(email: string, code: string): Promise<void> {
    const url = this.config.get<string | null>("auth.smtpUrl");
    if (!url) return;
    const transporter = nodemailer.createTransport(url);
    await transporter.sendMail({
      from: this.config.get<string>("auth.mailFrom") ?? "no-reply@junxef.local",
      to: email,
      subject: "Restablece tu contraseña en junxef",
      text: `Tu código de restablecimiento es ${code}. Expira en 10 minutos.`,
    });
  }
}
