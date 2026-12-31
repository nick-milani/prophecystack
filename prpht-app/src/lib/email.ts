/**
 * Email service for sending notifications
 * Uses Resend API for email delivery
 */

import { Resend } from 'resend';
import '@/lib/logging'; // Initialize log buffer

interface EmailOptions {
  to: string;
  subject: string;
  html: string;
  from?: string;
}

let resendInstance: Resend | null = null;

// Lazy load Resend to avoid errors if API key is missing
function getResend(): Resend | null {
  if (!process.env.RESEND_API_KEY) {
    console.warn('RESEND_API_KEY is not set. Email notifications will be disabled.');
    return null;
  }

  if (!resendInstance) {
    try {
      resendInstance = new Resend(process.env.RESEND_API_KEY);
    } catch (error) {
      console.error('Failed to initialize Resend:', error);
      return null;
    }
  }

  return resendInstance;
}

export async function sendEmail(options: EmailOptions): Promise<boolean> {
  // Check API key first
  if (!process.env.RESEND_API_KEY) {
    console.error('RESEND_API_KEY is not set in environment variables. Cannot send email.');
    return false;
  }

  const client = getResend();
  if (!client) {
    console.error('Failed to initialize Resend client. Cannot send email.');
    return false;
  }

  const fromEmail = options.from || process.env.RESEND_FROM_EMAIL || 'prophecystack <onboarding@resend.dev>';
  
  // Check if using test domain and sending to non-owner email
  const isTestDomain = fromEmail.includes('@resend.dev');
  const accountOwnerEmail = process.env.RESEND_ACCOUNT_OWNER_EMAIL || '';
  if (isTestDomain && options.to !== accountOwnerEmail) {
    const errorMessage = `Cannot send email to ${options.to} using test domain. Resend test domain (onboarding@resend.dev) only allows sending to the account owner (${accountOwnerEmail}).\n\n` +
      `To fix this:\n` +
      `1. Go to https://resend.com/domains and verify your domain (e.g., prophecystack.ai)\n` +
      `2. Add RESEND_FROM_EMAIL to your .env.local:\n` +
      `   RESEND_FROM_EMAIL="prophecystack <noreply@yourdomain.com>"\n` +
      `3. Replace "yourdomain.com" with your verified domain`;
    
    console.error('❌ Email sending blocked:', errorMessage);
    
    // In development, log the email instead of failing
    if (process.env.NODE_ENV === 'development') {
      console.log('📧 [DEV MODE] Email would be sent:', {
        to: options.to,
        from: fromEmail,
        subject: options.subject,
        html: options.html.substring(0, 200) + '...',
      });
      return false; // Return false but don't throw in dev
    }
    
    throw new Error(errorMessage);
  }
  
  console.log('Attempting to send email:', {
    to: options.to,
    from: fromEmail,
    subject: options.subject,
    hasApiKey: !!process.env.RESEND_API_KEY,
  });

  try {
    const result = await client.emails.send({
      from: fromEmail,
      to: options.to,
      subject: options.subject,
      html: options.html,
    });

    // Resend v6 returns { data, error } structure
    if (result.error) {
      const errorMessage = result.error.message || 'Unknown Resend API error';
      const errorDetails = {
        error: result.error,
        message: errorMessage,
        name: result.error.name || 'ResendError',
        statusCode: result.error.statusCode,
        to: options.to,
        from: fromEmail,
      };
      console.error('Resend API error:', errorDetails);
      
      // Provide helpful error message for domain verification issue
      if (result.error.statusCode === 403 && errorMessage.includes('verify a domain')) {
        throw new Error(
          `Email sending failed: ${errorMessage}\n\n` +
          `To fix this:\n` +
          `1. Go to https://resend.com/domains and verify your domain\n` +
          `2. Update RESEND_FROM_EMAIL in .env.local to use your verified domain\n` +
        `Example: prophecystack <noreply@yourdomain.com>`
        );
      }
      
      throw new Error(`Resend API error: ${errorMessage}`);
    }

    if (!result.data) {
      console.error('Resend API returned no data:', result);
      throw new Error('Resend API returned no data');
    }

    console.log('✅ Email sent successfully:', {
      to: options.to,
      id: result.data.id,
      from: fromEmail,
    });
    return true;
  } catch (error: any) {
    const errorDetails = {
      error: error.message,
      name: error.name,
      stack: error.stack,
      to: options.to,
      from: fromEmail,
      details: error,
    };
    console.error('❌ Exception sending email:', errorDetails);
    // Re-throw to let caller handle it
    throw error;
  }
}

/**
 * Send waitlist approval email
 */
export async function sendWaitlistApprovalEmail(email: string): Promise<boolean> {
  // Import token generation dynamically to avoid circular deps
  const { generateInviteToken } = await import('./invite-token');
  const token = generateInviteToken(email);
  const baseUrl = process.env.NEXTAUTH_URL || 'http://localhost:3000';
  const signupUrl = `${baseUrl}/signup?email=${encodeURIComponent(email)}&token=${token}`;
  
  try {
    const html = `
    <!DOCTYPE html>
    <html>
      <head>
        <meta charset="utf-8">
        <meta name="viewport" content="width=device-width, initial-scale=1.0">
        <title>Welcome to prophecystack</title>
      </head>
      <body style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif; line-height: 1.6; color: #f2f2ff; max-width: 600px; margin: 0 auto; padding: 20px; background: #0a0a0f;">
        <div style="background: #1f2937; padding: 30px; text-align: center; border-radius: 8px 8px 0 0; border: 1px solid rgba(0,255,65,0.3); border-bottom: none;">
          <h1 style="color: #00ff41; margin: 0; font-size: 28px;">&gt; prophecystack</h1>
        </div>
        <div style="background: #1f2937; padding: 40px; border: 1px solid rgba(0,255,65,0.3); border-top: none; border-radius: 0 0 8px 8px;">
          <h2 style="color: #f2f2ff; margin-top: 0;">You're in! 🎉</h2>
          <p style="color: #9a9ab5; font-size: 16px;">
            Great news! Your waitlist application has been approved. You now have access to prophecystack.
          </p>
          <p style="color: #9a9ab5; font-size: 16px;">
            Get started by creating your account:
          </p>
          <div style="text-align: center; margin: 30px 0;">
            <a href="${signupUrl}" 
               style="display: inline-block; background: rgba(0,255,65,0.15); color: #00ff41; padding: 14px 28px; text-decoration: none; border-radius: 6px; font-weight: 600; font-size: 16px; border: 1px solid rgba(0,255,65,0.4);">
              Create Your Account
            </a>
          </div>
          <p style="color: #6b7280; font-size: 14px; margin-top: 30px;">
            This link expires in 7 days. If you have any questions, reach out to <a href="mailto:help@prophecystack.ai" style="color: #00ff41;">help@prophecystack.ai</a>
          </p>
        </div>
        <div style="text-align: center; margin-top: 20px; color: #6b7280; font-size: 12px;">
          <p>&copy; 2026 prophecystack.ai. All rights reserved.</p>
        </div>
      </body>
    </html>
  `;

    return await sendEmail({
      to: email,
      subject: 'Welcome to prophecystack - Your access has been approved!',
      html,
    });
  } catch (error: any) {
    console.error(`Failed to send waitlist approval email to ${email}:`, error);
    throw error; // Re-throw so caller can handle
  }
}

/**
 * Send workspace invitation email
 */
export async function sendWorkspaceInvitationEmail(
  email: string,
  data: {
    workspaceName: string;
    organizationName: string;
    inviterEmail?: string;
    role: string;
  }
): Promise<boolean> {
  try {
    const baseUrl = process.env.NEXTAUTH_URL || 'http://localhost:3000';
    const workspaceUrl = `${baseUrl}/dashboard`;
    
    const roleDescription = 
      data.role === 'admin' ? 'Admin - Can manage members and settings'
      : data.role === 'viewer' ? 'Viewer - Read-only access'
      : 'Member - Can view and edit prophecies';

    const html = `
    <!DOCTYPE html>
    <html>
      <head>
        <meta charset="utf-8">
        <meta name="viewport" content="width=device-width, initial-scale=1.0">
        <title>Workspace Invitation - ${data.workspaceName}</title>
      </head>
      <body style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif; line-height: 1.6; color: #333; max-width: 600px; margin: 0 auto; padding: 20px;">
        <div style="background: #00ff41; padding: 30px; text-align: center; border-radius: 8px 8px 0 0;">
          <h1 style="color: #fff; margin: 0; font-size: 28px;">&gt; prophecystack</h1>
        </div>
        <div style="background: #fff; padding: 40px; border: 1px solid #e0e0e0; border-top: none; border-radius: 0 0 8px 8px;">
          <h2 style="color: #333; margin-top: 0;">You've been invited! 🎉</h2>
          <p style="color: #666; font-size: 16px;">
            ${data.inviterEmail ? `${data.inviterEmail} has invited you` : 'You have been invited'} to join a workspace.
          </p>
          
          <div style="background: #f9f9f9; padding: 20px; border-radius: 6px; margin: 20px 0;">
            <p style="margin: 5px 0; font-size: 14px;"><strong>Organization:</strong> ${data.organizationName}</p>
            <p style="margin: 5px 0; font-size: 14px;"><strong>Workspace:</strong> ${data.workspaceName}</p>
            <p style="margin: 5px 0; font-size: 14px;"><strong>Role:</strong> ${roleDescription}</p>
          </div>
          
          <p style="color: #666; font-size: 16px;">
            Access your workspace to start collaborating:
          </p>
          <div style="text-align: center; margin: 30px 0;">
            <a href="${workspaceUrl}" 
               style="display: inline-block; background: #00ff41; color: #0a0a0a; padding: 14px 28px; text-decoration: none; border-radius: 6px; font-weight: 600; font-size: 16px;">
              Open Workspace
            </a>
          </div>
          <p style="color: #999; font-size: 14px; margin-top: 30px;">
            If you have any questions, reach out to <a href="mailto:help@prophecystack.ai" style="color: #00ff41;">help@prophecystack.ai</a>
          </p>
        </div>
        <div style="text-align: center; margin-top: 20px; color: #999; font-size: 12px;">
          <p>&copy; 2026 prophecystack.ai. All rights reserved.</p>
        </div>
      </body>
    </html>
  `;

    return await sendEmail({
      to: email,
      subject: `You've been invited to ${data.workspaceName} on prophecystack`,
      html,
    });
  } catch (error: any) {
    console.error(`Failed to send workspace invitation email to ${email}:`, error);
    throw error; // Re-throw so caller can handle
  }
}

/**
 * Send invitation email to a user who doesn't have an account yet
 */
export async function sendNewUserInvitationEmail(
  email: string,
  data: {
    workspaceName: string;
    organizationName: string;
    inviterEmail?: string;
    role: string;
    inviteToken: string;
  }
): Promise<boolean> {
  try {
    const baseUrl = process.env.NEXTAUTH_URL || 'http://localhost:3000';
    const signupUrl = `${baseUrl}/signup?invite=${data.inviteToken}`;
    
    const roleDescription = 
      data.role === 'admin' ? 'Admin - Can manage members and settings'
      : data.role === 'viewer' ? 'Viewer - Read-only access'
      : 'Member - Can view and edit prophecies';

    const html = `
    <!DOCTYPE html>
    <html>
      <head>
        <meta charset="utf-8">
        <meta name="viewport" content="width=device-width, initial-scale=1.0">
        <title>You're Invited to prophecystack!</title>
      </head>
      <body style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif; line-height: 1.6; color: #e0e0e0; max-width: 600px; margin: 0 auto; padding: 20px; background: #0a0a10;">
        <div style="background: linear-gradient(135deg, rgba(0,255,65,0.15) 0%, rgba(0,200,50,0.1) 100%); padding: 30px; text-align: center; border-radius: 12px 12px 0 0; border: 1px solid rgba(0,255,65,0.3); border-bottom: none;">
          <h1 style="color: #00ff41; margin: 0; font-size: 28px; font-weight: 700;">&gt; prophecystack</h1>
          <p style="color: #9a9ab5; margin: 10px 0 0 0; font-size: 14px;">The Integration Fabric for Your Apps</p>
        </div>
        <div style="background: #111118; padding: 40px; border: 1px solid rgba(255,255,255,0.1); border-top: none; border-radius: 0 0 12px 12px;">
          <h2 style="color: #f2f2ff; margin-top: 0;">You're Invited! 🎉</h2>
          <p style="color: #9a9ab5; font-size: 16px;">
            ${data.inviterEmail ? `<strong style="color:#00ff41">${data.inviterEmail}</strong> has invited you` : 'You have been invited'} to join a workspace on prophecystack.
          </p>
          
          <div style="background: rgba(0,255,65,0.05); padding: 20px; border-radius: 8px; margin: 20px 0; border: 1px solid rgba(0,255,65,0.2);">
            <p style="margin: 5px 0; font-size: 14px; color: #f2f2ff;"><strong style="color:#00ff41;">Organization:</strong> ${data.organizationName}</p>
            <p style="margin: 5px 0; font-size: 14px; color: #f2f2ff;"><strong style="color:#00ff41;">Workspace:</strong> ${data.workspaceName}</p>
            <p style="margin: 5px 0; font-size: 14px; color: #f2f2ff;"><strong style="color:#00ff41;">Your Role:</strong> ${roleDescription}</p>
          </div>
          
          <p style="color: #9a9ab5; font-size: 16px;">
            Create your account to join the workspace and start building powerful integrations:
          </p>
          <div style="text-align: center; margin: 30px 0;">
            <a href="${signupUrl}" 
               style="display: inline-block; background: #00ff41; color: #050505; padding: 14px 32px; text-decoration: none; border-radius: 8px; font-weight: 700; font-size: 16px;">
              Create Account & Join
            </a>
          </div>
          <p style="color: #666; font-size: 13px; text-align: center;">
            This invitation expires in 7 days.
          </p>
          <p style="color: #666; font-size: 14px; margin-top: 30px;">
            If you have any questions, reach out to <a href="mailto:help@prophecystack.ai" style="color: #00ff41;">help@prophecystack.ai</a>
          </p>
        </div>
        <div style="text-align: center; margin-top: 20px; color: #555; font-size: 12px;">
          <p>&copy; 2026 prophecystack.ai. All rights reserved.</p>
        </div>
      </body>
    </html>
  `;

    return await sendEmail({
      to: email,
      subject: `${data.inviterEmail || 'Someone'} invited you to ${data.workspaceName} on prophecystack`,
      html,
    });
  } catch (error: any) {
    console.error(`Failed to send new user invitation email to ${email}:`, error);
    throw error;
  }
}

/**
 * Send admin notification when someone joins the waitlist
 */
export async function sendWaitlistSignupNotificationEmail(data: {
  email: string;
  notes?: string | null;
}): Promise<boolean> {
  const adminEmail = process.env.ADMIN_EMAIL;
  if (!adminEmail) {
    console.warn('ADMIN_EMAIL not set - skipping waitlist signup notification');
    return false;
  }

  const baseUrl = process.env.NEXTAUTH_URL || 'http://localhost:3000';
  const waitlistUrl = `${baseUrl}/admin/waitlist`;

  const html = `
    <!DOCTYPE html>
    <html>
      <head>
        <meta charset="utf-8">
        <meta name="viewport" content="width=device-width, initial-scale=1.0">
        <title>New Waitlist Signup</title>
      </head>
      <body style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif; line-height: 1.6; color: #333; max-width: 600px; margin: 0 auto; padding: 20px;">
        <div style="background: #00ff41; padding: 30px; text-align: center; border-radius: 8px 8px 0 0;">
          <h1 style="color: #000; margin: 0; font-size: 24px;">📋 New Waitlist Signup</h1>
        </div>
        <div style="background: #fff; padding: 40px; border: 1px solid #e0e0e0; border-top: none; border-radius: 0 0 8px 8px;">
          <p style="color: #666; font-size: 16px;">
            Someone just signed up for the waitlist!
          </p>
          
          <div style="background: #f9f9f9; padding: 20px; border-radius: 6px; margin: 20px 0;">
            <p style="margin: 5px 0; font-size: 14px;"><strong>Email:</strong> ${data.email}</p>
            ${data.notes ? `<p style="margin: 10px 0 5px 0; font-size: 14px;"><strong>Notes:</strong></p><p style="margin: 0; font-size: 14px; color: #666; background: #fff; padding: 10px; border-radius: 4px;">${data.notes}</p>` : ''}
          </div>
          
          <div style="text-align: center; margin: 30px 0;">
            <a href="${waitlistUrl}" 
               style="display: inline-block; background: #00ff41; color: #000; padding: 14px 28px; text-decoration: none; border-radius: 6px; font-weight: 600; font-size: 16px;">
              Review Waitlist
            </a>
          </div>
        </div>
        <div style="text-align: center; margin-top: 20px; color: #999; font-size: 12px;">
          <p>&copy; 2026 prophecystack.ai. All rights reserved.</p>
        </div>
      </body>
    </html>
  `;

  try {
    return await sendEmail({
      to: adminEmail,
      subject: `📋 New Waitlist Signup: ${data.email}`,
      html,
    });
  } catch (error) {
    console.error('Failed to send waitlist signup notification:', error);
    return false;
  }
}

/**
 * Send waitlist rejection email (optional, can be disabled)
 */
export async function sendWaitlistRejectionEmail(email: string, reason?: string): Promise<boolean> {
  if (process.env.SEND_REJECTION_EMAILS !== 'true') {
    return false; // Don't send rejection emails by default
  }

  const html = `
    <!DOCTYPE html>
    <html>
      <head>
        <meta charset="utf-8">
        <meta name="viewport" content="width=device-width, initial-scale=1.0">
        <title>prophecystack Waitlist Update</title>
      </head>
      <body style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif; line-height: 1.6; color: #333; max-width: 600px; margin: 0 auto; padding: 20px;">
        <div style="background: #f5f5f5; padding: 30px; text-align: center; border-radius: 8px 8px 0 0;">
          <h1 style="color: #333; margin: 0; font-size: 28px;">&gt; prophecystack</h1>
        </div>
        <div style="background: #fff; padding: 40px; border: 1px solid #e0e0e0; border-top: none; border-radius: 0 0 8px 8px;">
          <h2 style="color: #333; margin-top: 0;">Waitlist Update</h2>
          <p style="color: #666; font-size: 16px;">
            Thank you for your interest in prophecystack. Unfortunately, we're not able to approve your waitlist application at this time.
          </p>
          ${reason ? `<p style="color: #666; font-size: 16px;"><strong>Reason:</strong> ${reason}</p>` : ''}
          <p style="color: #666; font-size: 16px;">
            We appreciate your interest and encourage you to check back later as we expand access.
          </p>
        </div>
        <div style="text-align: center; margin-top: 20px; color: #999; font-size: 12px;">
          <p>&copy; 2026 prophecystack.ai. All rights reserved.</p>
        </div>
      </body>
    </html>
  `;

  return sendEmail({
    to: email,
    subject: 'prophecystack Waitlist Update',
    html,
  });
}

// ============================================
// Prophecy & Run Notifications
// ============================================

interface ProphecyFailureEmailData {
  prophecyName: string;
  prophecyId: string;
  environmentName: string;
  errorMessage: string;
  runId: string;
  failedAt: Date;
  consecutiveFailures?: number;
}

/**
 * Send prophecy failure alert email
 */
export async function sendProphecyFailureEmail(
  email: string,
  data: ProphecyFailureEmailData
): Promise<boolean> {
  const baseUrl = process.env.NEXTAUTH_URL || 'http://localhost:3000';
  const runUrl = `${baseUrl}/monitoring?run=${data.runId}`;
  const prophecyUrl = `${baseUrl}/prophecies/${data.prophecyId}`;
  
  const failedAtFormatted = data.failedAt.toLocaleString('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    timeZoneName: 'short',
  });

  const consecutiveWarning = data.consecutiveFailures && data.consecutiveFailures > 1
    ? `<p style="color: #ff4d6d; font-size: 14px; background: #fff0f3; padding: 10px; border-radius: 4px; margin-top: 15px;">
        ⚠️ This prophecy has failed <strong>${data.consecutiveFailures} times in a row</strong>. Consider pausing it until the issue is resolved.
      </p>`
    : '';

  const html = `
    <!DOCTYPE html>
    <html>
      <head>
        <meta charset="utf-8">
        <meta name="viewport" content="width=device-width, initial-scale=1.0">
        <title>Prophecy Failed - ${data.prophecyName}</title>
      </head>
      <body style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif; line-height: 1.6; color: #333; max-width: 600px; margin: 0 auto; padding: 20px;">
        <div style="background: #ff4d6d; padding: 30px; text-align: center; border-radius: 8px 8px 0 0;">
          <h1 style="color: #fff; margin: 0; font-size: 24px;">⚠️ Prophecy Failed</h1>
        </div>
        <div style="background: #fff; padding: 40px; border: 1px solid #e0e0e0; border-top: none; border-radius: 0 0 8px 8px;">
          <h2 style="color: #333; margin-top: 0;">${data.prophecyName}</h2>
          
          <div style="background: #f9f9f9; padding: 15px; border-radius: 6px; margin: 20px 0;">
            <p style="margin: 5px 0; font-size: 14px;"><strong>Environment:</strong> ${data.environmentName}</p>
            <p style="margin: 5px 0; font-size: 14px;"><strong>Failed at:</strong> ${failedAtFormatted}</p>
          </div>
          
          <div style="background: #fff0f3; border-left: 4px solid #ff4d6d; padding: 15px; margin: 20px 0;">
            <p style="margin: 0; font-size: 14px; color: #333;"><strong>Error:</strong></p>
            <p style="margin: 5px 0 0 0; font-size: 14px; color: #666; font-family: monospace; word-break: break-word;">${data.errorMessage}</p>
          </div>
          
          ${consecutiveWarning}
          
          <div style="text-align: center; margin: 30px 0;">
            <a href="${runUrl}" 
               style="display: inline-block; background: #333; color: #fff; padding: 12px 24px; text-decoration: none; border-radius: 6px; font-weight: 600; font-size: 14px; margin-right: 10px;">
              View Run Details
            </a>
            <a href="${prophecyUrl}" 
               style="display: inline-block; background: #00ff41; color: #000; padding: 12px 24px; text-decoration: none; border-radius: 6px; font-weight: 600; font-size: 14px;">
              Edit Prophecy
            </a>
          </div>
        </div>
        <div style="text-align: center; margin-top: 20px; color: #999; font-size: 12px;">
          <p>You're receiving this because you're an admin of this workspace.</p>
          <p>&copy; 2026 prophecystack.ai. All rights reserved.</p>
        </div>
      </body>
    </html>
  `;

  return sendEmail({
    to: email,
    subject: `🚨 Prophecy Failed: ${data.prophecyName}`,
    html,
  });
}

// ============================================
// Integration Notifications
// ============================================

interface IntegrationExpiringEmailData {
  integrationName: string;
  integrationId: string;
  provider: string;
  environmentName: string;
  expiresAt: Date;
  daysUntilExpiry: number;
}

/**
 * Send integration credential expiring warning email
 */
export async function sendIntegrationExpiringEmail(
  email: string,
  data: IntegrationExpiringEmailData
): Promise<boolean> {
  const baseUrl = process.env.NEXTAUTH_URL || 'http://localhost:3000';
  const integrationUrl = `${baseUrl}/integrations/${data.integrationId}`;
  
  const expiresAtFormatted = data.expiresAt.toLocaleDateString('en-US', {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
    year: 'numeric',
  });

  const urgencyColor = data.daysUntilExpiry <= 1 ? '#ff4d6d' : data.daysUntilExpiry <= 3 ? '#ffba0a' : '#00ff41';
  const urgencyText = data.daysUntilExpiry <= 1 
    ? 'expires tomorrow' 
    : data.daysUntilExpiry <= 3 
      ? `expires in ${data.daysUntilExpiry} days`
      : `expires in ${data.daysUntilExpiry} days`;

  const html = `
    <!DOCTYPE html>
    <html>
      <head>
        <meta charset="utf-8">
        <meta name="viewport" content="width=device-width, initial-scale=1.0">
        <title>Integration Expiring - ${data.integrationName}</title>
      </head>
      <body style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif; line-height: 1.6; color: #333; max-width: 600px; margin: 0 auto; padding: 20px;">
        <div style="background: ${urgencyColor}; padding: 30px; text-align: center; border-radius: 8px 8px 0 0;">
          <h1 style="color: ${data.daysUntilExpiry <= 3 ? '#000' : '#fff'}; margin: 0; font-size: 24px;">🔑 Credential Expiring Soon</h1>
        </div>
        <div style="background: #fff; padding: 40px; border: 1px solid #e0e0e0; border-top: none; border-radius: 0 0 8px 8px;">
          <h2 style="color: #333; margin-top: 0;">${data.integrationName}</h2>
          <p style="color: #666; font-size: 16px;">
            Your <strong>${data.provider}</strong> integration credential ${urgencyText}.
          </p>
          
          <div style="background: #f9f9f9; padding: 15px; border-radius: 6px; margin: 20px 0;">
            <p style="margin: 5px 0; font-size: 14px;"><strong>Provider:</strong> ${data.provider}</p>
            <p style="margin: 5px 0; font-size: 14px;"><strong>Environment:</strong> ${data.environmentName}</p>
            <p style="margin: 5px 0; font-size: 14px;"><strong>Expires:</strong> ${expiresAtFormatted}</p>
          </div>
          
          <p style="color: #666; font-size: 14px;">
            To prevent prophecy failures, please refresh or reconnect this integration before it expires.
          </p>
          
          <div style="text-align: center; margin: 30px 0;">
            <a href="${integrationUrl}" 
               style="display: inline-block; background: #00ff41; color: #000; padding: 14px 28px; text-decoration: none; border-radius: 6px; font-weight: 600; font-size: 16px;">
              Refresh Credentials
            </a>
          </div>
        </div>
        <div style="text-align: center; margin-top: 20px; color: #999; font-size: 12px;">
          <p>&copy; 2026 prophecystack.ai. All rights reserved.</p>
        </div>
      </body>
    </html>
  `;

  return sendEmail({
    to: email,
    subject: `🔑 Integration Expiring: ${data.integrationName} (${data.provider})`,
    html,
  });
}

// ============================================
// System Notifications
// ============================================

interface DailySummaryEmailData {
  workspaceName: string;
  date: Date;
  totalRuns: number;
  successfulRuns: number;
  failedRuns: number;
  activeProphecies: number;
  topProphecies: Array<{ name: string; runs: number; successRate: number }>;
  recentFailures: Array<{ prophecyName: string; error: string; time: Date }>;
}

/**
 * Send daily summary email
 */
export async function sendDailySummaryEmail(
  email: string,
  data: DailySummaryEmailData
): Promise<boolean> {
  const baseUrl = process.env.NEXTAUTH_URL || 'http://localhost:3000';
  const successRate = data.totalRuns > 0 
    ? Math.round((data.successfulRuns / data.totalRuns) * 100) 
    : 100;
  
  const dateFormatted = data.date.toLocaleDateString('en-US', {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
    year: 'numeric',
  });

  const statusColor = successRate >= 95 ? '#00ff41' : successRate >= 80 ? '#ffba0a' : '#ff4d6d';

  const topPropheciesHtml = data.topProphecies.length > 0
    ? data.topProphecies.map(p => `
        <tr>
          <td style="padding: 8px; border-bottom: 1px solid #eee;">${p.name}</td>
          <td style="padding: 8px; border-bottom: 1px solid #eee; text-align: center;">${p.runs}</td>
          <td style="padding: 8px; border-bottom: 1px solid #eee; text-align: center;">${p.successRate}%</td>
        </tr>
      `).join('')
    : '<tr><td colspan="3" style="padding: 8px; text-align: center; color: #999;">No runs today</td></tr>';

  const recentFailuresHtml = data.recentFailures.length > 0
    ? `
      <h3 style="color: #ff4d6d; margin-top: 30px;">Recent Failures</h3>
      <ul style="padding-left: 20px;">
        ${data.recentFailures.map(f => `
          <li style="margin-bottom: 10px;">
            <strong>${f.prophecyName}</strong><br>
            <span style="color: #666; font-size: 13px;">${f.error.substring(0, 100)}${f.error.length > 100 ? '...' : ''}</span>
          </li>
        `).join('')}
      </ul>
    `
    : '';

  const html = `
    <!DOCTYPE html>
    <html>
      <head>
        <meta charset="utf-8">
        <meta name="viewport" content="width=device-width, initial-scale=1.0">
        <title>Daily Summary - ${data.workspaceName}</title>
      </head>
      <body style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif; line-height: 1.6; color: #333; max-width: 600px; margin: 0 auto; padding: 20px;">
        <div style="background: #0a0a0f; padding: 30px; text-align: center; border-radius: 8px 8px 0 0;">
          <h1 style="color: #00ff41; margin: 0; font-size: 24px;">&gt; Daily Summary</h1>
          <p style="color: #9a9ab5; margin: 10px 0 0 0; font-size: 14px;">${dateFormatted}</p>
        </div>
        <div style="background: #fff; padding: 40px; border: 1px solid #e0e0e0; border-top: none; border-radius: 0 0 8px 8px;">
          <h2 style="color: #333; margin-top: 0;">${data.workspaceName}</h2>
          
          <!-- Stats Grid -->
          <div style="display: flex; justify-content: space-between; margin: 20px 0; text-align: center;">
            <div style="flex: 1; padding: 15px; background: #f9f9f9; border-radius: 6px; margin-right: 10px;">
              <div style="font-size: 28px; font-weight: 700; color: ${statusColor};">${successRate}%</div>
              <div style="font-size: 12px; color: #666; text-transform: uppercase;">Success Rate</div>
            </div>
            <div style="flex: 1; padding: 15px; background: #f9f9f9; border-radius: 6px; margin-right: 10px;">
              <div style="font-size: 28px; font-weight: 700; color: #333;">${data.totalRuns}</div>
              <div style="font-size: 12px; color: #666; text-transform: uppercase;">Total Runs</div>
            </div>
            <div style="flex: 1; padding: 15px; background: #f9f9f9; border-radius: 6px;">
              <div style="font-size: 28px; font-weight: 700; color: #333;">${data.activeProphecies}</div>
              <div style="font-size: 12px; color: #666; text-transform: uppercase;">Active</div>
            </div>
          </div>
          
          <!-- Top Prophecies -->
          <h3 style="color: #333; margin-top: 30px;">Top Prophecies</h3>
          <table style="width: 100%; border-collapse: collapse; font-size: 14px;">
            <thead>
              <tr style="background: #f5f5f5;">
                <th style="padding: 8px; text-align: left;">Prophecy</th>
                <th style="padding: 8px; text-align: center;">Runs</th>
                <th style="padding: 8px; text-align: center;">Success</th>
              </tr>
            </thead>
            <tbody>
              ${topPropheciesHtml}
            </tbody>
          </table>
          
          ${recentFailuresHtml}
          
          <div style="text-align: center; margin: 30px 0;">
            <a href="${baseUrl}/monitoring" 
               style="display: inline-block; background: #00ff41; color: #000; padding: 14px 28px; text-decoration: none; border-radius: 6px; font-weight: 600; font-size: 16px;">
              View Full Dashboard
            </a>
          </div>
        </div>
        <div style="text-align: center; margin-top: 20px; color: #999; font-size: 12px;">
          <p>&copy; 2026 prophecystack.ai. All rights reserved.</p>
        </div>
      </body>
    </html>
  `;

  return sendEmail({
    to: email,
    subject: `📊 Daily Summary: ${data.workspaceName} - ${successRate}% success rate`,
    html,
  });
}

