import asyncio
import html
import smtplib
from email.mime.multipart import MIMEMultipart
from email.mime.text import MIMEText
from email.utils import formataddr

from app.config import get_settings
from app.core.logging import logger


class EmailService:
    """Handles transactional email delivery for verification and password resets."""

    def __init__(self) -> None:
        self.settings = get_settings()

    def is_smtp_configured(self) -> bool:
        """Returns True when SMTP host and sender credentials are configured."""
        return bool(self.settings.SMTP_HOST.strip() and self.settings.SMTP_USER.strip())

    def _send_smtp_sync(self, to_email: str, subject: str, html_body: str, text_body: str) -> None:
        msg = MIMEMultipart("alternative")
        msg["Subject"] = subject
        msg["From"] = formataddr((self.settings.SMTP_FROM_NAME, self.settings.SMTP_FROM_EMAIL or self.settings.SMTP_USER))
        msg["To"] = to_email
        msg.attach(MIMEText(text_body, "plain", "utf-8"))
        msg.attach(MIMEText(html_body, "html", "utf-8"))

        if self.settings.SMTP_PORT == 465:
            with smtplib.SMTP_SSL(self.settings.SMTP_HOST, self.settings.SMTP_PORT, timeout=15) as server:
                if self.settings.SMTP_USER and self.settings.SMTP_PASSWORD:
                    server.login(self.settings.SMTP_USER, self.settings.SMTP_PASSWORD)
                server.send_message(msg)
        else:
            with smtplib.SMTP(self.settings.SMTP_HOST, self.settings.SMTP_PORT, timeout=15) as server:
                if self.settings.SMTP_USE_TLS:
                    server.starttls()
                if self.settings.SMTP_USER and self.settings.SMTP_PASSWORD:
                    server.login(self.settings.SMTP_USER, self.settings.SMTP_PASSWORD)
                server.send_message(msg)

    async def send_email(self, to_email: str, subject: str, html_body: str, text_body: str) -> bool:
        """Sends an email via SMTP when configured; returns False if skipped or failed."""
        if not self.is_smtp_configured():
            logger.info(f"[EmailService DEV] SMTP not configured. Skipping send to {to_email} ({subject}).")
            return False
        try:
            await asyncio.to_thread(self._send_smtp_sync, to_email, subject, html_body, text_body)
            logger.info(f"[EmailService] Email sent to {to_email}: {subject}")
            return True
        except Exception as exc:
            logger.error(f"[EmailService] Failed to send email to {to_email}: {exc}")
            return False

    async def send_verification_email(
        self, to_email: str, user_name: str, verify_url: str, otp_code: str
    ) -> bool:
        safe_name = html.escape(user_name or "Mitra")
        safe_url = html.escape(verify_url, quote=True)
        safe_otp = html.escape(otp_code)
        subject = "Verifikasi Email Akun MITRA POS Anda"

        text_body = (
            f"Halo {user_name},\n\n"
            f"Terima kasih telah mendaftar di MITRA POS.\n"
            f"Gunakan kode OTP berikut untuk memverifikasi email Anda: {otp_code}\n"
            f"Atau klik tautan berikut (berlaku 24 jam):\n{verify_url}\n\n"
            f"Jika Anda tidak merasa mendaftar, abaikan email ini."
        )
        html_body = f"""
        <div style="font-family: Arial, sans-serif; max-width: 520px; margin: 0 auto; padding: 24px; color: #1e293b; border: 1px solid #e2e8f0; border-radius: 12px;">
          <h2 style="color: #dc2626; margin: 0 0 12px;">MITRA POS</h2>
          <p style="font-size: 14px; line-height: 1.6;">Halo <strong>{safe_name}</strong>,</p>
          <p style="font-size: 14px; line-height: 1.6;">
            Terima kasih telah mendaftar di MITRA POS. Gunakan kode verifikasi berikut atau klik tombol di bawah untuk memverifikasi alamat email Anda:
          </p>
          <div style="margin: 20px 0; padding: 14px; background: #f8fafc; border: 1px solid #cbd5e1; border-radius: 8px; text-align: center; font-size: 24px; font-weight: bold; letter-spacing: 6px; color: #0f172a;">
            {safe_otp}
          </div>
          <p style="text-align: center; margin: 20px 0;">
            <a href="{safe_url}" style="display: inline-block; background: #dc2626; color: #ffffff; text-decoration: none; font-weight: bold; padding: 12px 24px; border-radius: 8px; font-size: 14px;">
              Verifikasi Email Sekarang
            </a>
          </p>
          <p style="font-size: 12px; color: #64748b; line-height: 1.5;">
            Tautan dan kode berlaku selama 24 jam. Jika Anda tidak merasa mendaftarkan akun ini, Anda dapat mengabaikan email ini.
          </p>
        </div>
        """
        return await self.send_email(to_email, subject, html_body, text_body)

    async def send_password_reset_email(
        self, to_email: str, user_name: str, reset_url: str, otp_code: str
    ) -> bool:
        safe_name = html.escape(user_name or "Mitra")
        safe_url = html.escape(reset_url, quote=True)
        safe_otp = html.escape(otp_code)
        subject = "Reset Kata Sandi Akun MITRA POS"

        text_body = (
            f"Halo {user_name},\n\n"
            f"Kami menerima permintaan untuk mengatur ulang kata sandi akun MITRA POS Anda.\n"
            f"Gunakan kode OTP berikut: {otp_code}\n"
            f"Atau buka tautan berikut (berlaku 30 menit):\n{reset_url}\n\n"
            f"Jika Anda tidak meminta reset kata sandi, abaikan email ini."
        )
        html_body = f"""
        <div style="font-family: Arial, sans-serif; max-width: 520px; margin: 0 auto; padding: 24px; color: #1e293b; border: 1px solid #e2e8f0; border-radius: 12px;">
          <h2 style="color: #dc2626; margin: 0 0 12px;">MITRA POS</h2>
          <p style="font-size: 14px; line-height: 1.6;">Halo <strong>{safe_name}</strong>,</p>
          <p style="font-size: 14px; line-height: 1.6;">
            Kami menerima permintaan untuk mengatur ulang kata sandi akun Anda. Masukkan kode OTP berikut atau klik tombol di bawah:
          </p>
          <div style="margin: 20px 0; padding: 14px; background: #f8fafc; border: 1px solid #cbd5e1; border-radius: 8px; text-align: center; font-size: 24px; font-weight: bold; letter-spacing: 6px; color: #0f172a;">
            {safe_otp}
          </div>
          <p style="text-align: center; margin: 20px 0;">
            <a href="{safe_url}" style="display: inline-block; background: #dc2626; color: #ffffff; text-decoration: none; font-weight: bold; padding: 12px 24px; border-radius: 8px; font-size: 14px;">
              Atur Ulang Kata Sandi
            </a>
          </p>
          <p style="font-size: 12px; color: #64748b; line-height: 1.5;">
            Tautan dan kode berlaku selama 30 menit. Jika Anda tidak meminta reset kata sandi, abaikan email ini dan akun Anda tetap aman.
          </p>
        </div>
        """
        return await self.send_email(to_email, subject, html_body, text_body)

    async def send_staff_invitation_email(
        self,
        to_email: str,
        invitee_name: str,
        business_name: str,
        role_label: str,
        branch_label: str,
        inviter_name: str,
        invite_url: str,
        has_existing_account: bool = False,
    ) -> bool:
        safe_name = html.escape(invitee_name or to_email.split("@")[0])
        safe_business = html.escape(business_name or "Toko MITRA")
        safe_role = html.escape(role_label or "Kasir")
        safe_branch = html.escape(branch_label or "Semua Cabang")
        safe_inviter = html.escape(inviter_name or "Pemilik Toko")
        safe_url = html.escape(invite_url, quote=True)

        action_label = (
            "Terima Undangan & Gabung"
            if has_existing_account
            else "Buat Akun & Gabung Sekarang"
        )
        intro_text = (
            f"Karena email ini sudah terdaftar di MITRA POS, kamu tinggal buka tautan di bawah dan konfirmasi password akunmu untuk langsung masuk ke tim {business_name}."
            if has_existing_account
            else f"Klik tombol di bawah untuk membuat akun MITRA POS terlebih dahulu. Setelah selesai daftar, akunmu otomatis masuk ke tim {business_name}."
        )
        intro_html = (
            f"Karena email ini sudah terdaftar di MITRA POS, kamu tinggal buka tombol di bawah dan konfirmasi password akunmu untuk langsung masuk ke tim <strong>{safe_business}</strong>."
            if has_existing_account
            else f"Klik tombol di bawah untuk membuat akun MITRA POS terlebih dahulu. Setelah selesai daftar, akunmu otomatis masuk ke daftar karyawan <strong>{safe_business}</strong>."
        )

        subject = f"Undangan Bergabung ke {business_name} di MITRA POS"
        text_body = (
            f"Halo {invitee_name or to_email.split('@')[0]},\n\n"
            f"{inviter_name or 'Pemilik Toko'} mengundang kamu bergabung ke {business_name} di MITRA POS.\n"
            f"Jabatan: {role_label}\n"
            f"Penempatan: {branch_label}\n\n"
            f"{intro_text}\n\n"
            f"Buka tautan undangan (berlaku 7 hari):\n{invite_url}\n\n"
            f"Jika kamu tidak mengenal pengirim undangan ini, abaikan email ini."
        )
        html_body = f"""
        <div style="font-family: Arial, sans-serif; max-width: 540px; margin: 0 auto; padding: 24px; color: #1e293b; border: 1px solid #e2e8f0; border-radius: 12px; background: #ffffff;">
          <h2 style="color: #dc2626; margin: 0 0 8px; font-size: 20px;">MITRA POS</h2>
          <p style="font-size: 13px; color: #64748b; margin: 0 0 20px;">Undangan Akun Karyawan</p>
          <p style="font-size: 14px; line-height: 1.6; margin: 0 0 12px;">Halo <strong>{safe_name}</strong>,</p>
          <p style="font-size: 14px; line-height: 1.6; margin: 0 0 16px;">
            <strong>{safe_inviter}</strong> mengundang kamu untuk bergabung ke <strong>{safe_business}</strong> di MITRA POS.
          </p>
          <div style="margin: 16px 0; padding: 14px 16px; background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 10px;">
            <table style="width: 100%; border-collapse: collapse; font-size: 13px;">
              <tr>
                <td style="padding: 4px 0; color: #64748b; width: 110px;">Toko</td>
                <td style="padding: 4px 0; color: #0f172a; font-weight: bold;">{safe_business}</td>
              </tr>
              <tr>
                <td style="padding: 4px 0; color: #64748b;">Jabatan</td>
                <td style="padding: 4px 0; color: #0f172a; font-weight: bold;">{safe_role}</td>
              </tr>
              <tr>
                <td style="padding: 4px 0; color: #64748b;">Cabang</td>
                <td style="padding: 4px 0; color: #0f172a; font-weight: bold;">{safe_branch}</td>
              </tr>
            </table>
          </div>
          <p style="font-size: 14px; line-height: 1.6; margin: 0 0 20px;">
            {intro_html}
          </p>
          <p style="text-align: center; margin: 24px 0;">
            <a href="{safe_url}" style="display: inline-block; background: #dc2626; color: #ffffff; text-decoration: none; font-weight: bold; padding: 12px 24px; border-radius: 10px; font-size: 14px;">
              {action_label}
            </a>
          </p>
          <p style="font-size: 12px; color: #64748b; line-height: 1.5; margin: 0 0 8px;">
            Kalau tombol di atas tidak bisa diklik, salin dan buka tautan berikut di browser:
          </p>
          <p style="font-size: 12px; color: #0f172a; word-break: break-all; background: #f8fafc; padding: 10px; border-radius: 8px; border: 1px solid #e2e8f0; margin: 0 0 16px;">
            {safe_url}
          </p>
          <p style="font-size: 12px; color: #64748b; line-height: 1.5; margin: 0;">
            Tautan undangan ini berlaku selama 7 hari. Jika kamu tidak merasa diundang, kamu bisa mengabaikan email ini.
          </p>
        </div>
        """
        return await self.send_email(to_email, subject, html_body, text_body)
