'use client';

import Link from 'next/link';

export default function TermsPage() {
  const sectionStyle = {
    marginBottom: '2.5rem',
  };

  const headingStyle = {
    fontSize: '1.25rem',
    fontWeight: 'bold' as const,
    marginBottom: '1rem',
    color: '#00ff41',
  };

  const paragraphStyle = {
    marginBottom: '1rem',
    color: '#a0a0a0',
  };

  const listStyle = {
    marginLeft: '1.5rem',
    marginBottom: '1rem',
    color: '#a0a0a0',
  };

  return (
    <div
      style={{
        minHeight: '100vh',
        background: '#000000',
        color: '#00ff41',
        fontFamily: '"Courier New", "Monaco", "Menlo", monospace',
        padding: '4rem 2rem',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        lineHeight: '1.8',
      }}
    >
      <div style={{ maxWidth: '800px', width: '100%' }}>
        {/* Header */}
        <div
          style={{
            fontSize: '3rem',
            fontWeight: 'bold',
            marginBottom: '1rem',
            textAlign: 'center',
            letterSpacing: '0.1em',
          }}
        >
          &gt; PS
        </div>

        <h1
          style={{
            fontSize: '2rem',
            fontWeight: 'bold',
            marginBottom: '0.5rem',
            textAlign: 'center',
          }}
        >
          Terms of Service
        </h1>

        <p
          style={{
            textAlign: 'center',
            color: '#666',
            marginBottom: '3rem',
            fontSize: '0.9rem',
          }}
        >
          Last updated: January 8, 2026
        </p>

        {/* Content */}
        <div style={sectionStyle}>
          <h2 style={headingStyle}>1. Acceptance of Terms</h2>
          <p style={paragraphStyle}>
            By accessing or using prophecystack.ai (&quot;Service&quot;), you agree to be bound by these Terms of Service. 
            If you do not agree to these terms, do not use the Service. We may update these terms at any time, 
            and your continued use of the Service constitutes acceptance of any changes.
          </p>
        </div>

        <div style={sectionStyle}>
          <h2 style={headingStyle}>2. Description of Service</h2>
          <p style={paragraphStyle}>
            Prophecystack is an integration platform that enables you to:
          </p>
          <ul style={listStyle}>
            <li>Create automated workflows (&quot;prophecies&quot;) that connect your applications and services</li>
            <li>Define triggers, steps, and actions using code (JavaScript, Python, or other languages)</li>
            <li>Connect to third-party services through OAuth and API integrations</li>
            <li>Use AI-powered features to assist in workflow creation and execution</li>
            <li>Collaborate with team members within organizations and workspaces</li>
          </ul>
          <p style={{ ...paragraphStyle, color: '#ffba0a' }}>
            <strong>Alpha Notice:</strong> The Service is currently in alpha. Features may change, 
            and you may experience bugs or service interruptions. We provide no guarantees of uptime or data persistence 
            during this phase.
          </p>
        </div>

        <div style={sectionStyle}>
          <h2 style={headingStyle}>3. Account Registration</h2>
          <p style={paragraphStyle}>
            To use the Service, you must create an account. You agree to:
          </p>
          <ul style={listStyle}>
            <li>Provide accurate and complete registration information</li>
            <li>Maintain the security of your password and account credentials</li>
            <li>Notify us immediately of any unauthorized access to your account</li>
            <li>Accept responsibility for all activities that occur under your account</li>
          </ul>
        </div>

        <div style={sectionStyle}>
          <h2 style={headingStyle}>4. Acceptable Use</h2>
          <p style={paragraphStyle}>
            You agree not to use the Service to:
          </p>
          <ul style={listStyle}>
            <li>Violate any applicable laws or regulations</li>
            <li>Infringe upon intellectual property rights of others</li>
            <li>Transmit malicious code, viruses, or harmful content</li>
            <li>Attempt to gain unauthorized access to other systems or data</li>
            <li>Harass, abuse, or harm other users</li>
            <li>Send spam or unsolicited communications</li>
            <li>Create workflows that process illegal content or facilitate illegal activities</li>
            <li>Circumvent rate limits or abuse system resources</li>
          </ul>
        </div>

        <div style={sectionStyle}>
          <h2 style={headingStyle}>5. Your Content and Data</h2>
          <p style={paragraphStyle}>
            You retain ownership of all content, data, and workflows you create using the Service. By using the Service, 
            you grant us a limited license to store, process, and transmit your data as necessary to provide the Service.
          </p>
          <p style={paragraphStyle}>
            You are responsible for:
          </p>
          <ul style={listStyle}>
            <li>Ensuring you have the right to use and share any data processed through your workflows</li>
            <li>Complying with applicable data protection laws when handling personal data</li>
            <li>Maintaining appropriate backups of your critical data</li>
            <li>The code and logic in your prophecies and their effects on connected systems</li>
          </ul>
        </div>

        <div style={sectionStyle}>
          <h2 style={headingStyle}>6. Third-Party Integrations</h2>
          <p style={paragraphStyle}>
            The Service allows you to connect to third-party applications and services. Your use of these 
            integrations is subject to the terms and policies of those third parties. We are not responsible 
            for the availability, security, or content of third-party services.
          </p>
          <p style={paragraphStyle}>
            When you authorize integrations, you grant us permission to access your data on those platforms 
            as necessary to execute your workflows.
          </p>
        </div>

        <div style={sectionStyle}>
          <h2 style={headingStyle}>7. AI Features</h2>
          <p style={paragraphStyle}>
            The Service includes AI-powered features for workflow assistance and automation. You acknowledge that:
          </p>
          <ul style={listStyle}>
            <li>AI outputs may not always be accurate and should be reviewed before use</li>
            <li>You are responsible for reviewing and approving AI-generated code or configurations</li>
            <li>AI features may use your prompts and workflow descriptions to improve the Service</li>
          </ul>
        </div>

        <div style={sectionStyle}>
          <h2 style={headingStyle}>8. Intellectual Property</h2>
          <p style={paragraphStyle}>
            The Service, including its design, features, and underlying technology, is owned by prophecystack.ai 
            and protected by intellectual property laws. You may not copy, modify, distribute, or reverse engineer 
            any part of the Service without our written permission.
          </p>
        </div>

        <div style={sectionStyle}>
          <h2 style={headingStyle}>9. Limitation of Liability</h2>
          <p style={paragraphStyle}>
            TO THE MAXIMUM EXTENT PERMITTED BY LAW, PROPHECYSTACK.AI SHALL NOT BE LIABLE FOR ANY INDIRECT, 
            INCIDENTAL, SPECIAL, CONSEQUENTIAL, OR PUNITIVE DAMAGES, INCLUDING LOSS OF PROFITS, DATA, 
            OR BUSINESS OPPORTUNITIES, ARISING FROM YOUR USE OF THE SERVICE.
          </p>
          <p style={paragraphStyle}>
            Our total liability shall not exceed the amount you paid us in the twelve months preceding 
            the claim, or $100, whichever is greater.
          </p>
        </div>

        <div style={sectionStyle}>
          <h2 style={headingStyle}>10. Disclaimer of Warranties</h2>
          <p style={paragraphStyle}>
            THE SERVICE IS PROVIDED &quot;AS IS&quot; AND &quot;AS AVAILABLE&quot; WITHOUT WARRANTIES OF ANY KIND, 
            EITHER EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO WARRANTIES OF MERCHANTABILITY, 
            FITNESS FOR A PARTICULAR PURPOSE, AND NON-INFRINGEMENT.
          </p>
        </div>

        <div style={sectionStyle}>
          <h2 style={headingStyle}>11. Termination</h2>
          <p style={paragraphStyle}>
            We may suspend or terminate your access to the Service at any time for violation of these terms 
            or for any other reason at our discretion. You may terminate your account at any time by 
            contacting us at help@prophecystack.ai.
          </p>
          <p style={paragraphStyle}>
            Upon termination, your right to use the Service ceases immediately. We may delete your data 
            after a reasonable retention period.
          </p>
        </div>

        <div style={sectionStyle}>
          <h2 style={headingStyle}>12. Governing Law</h2>
          <p style={paragraphStyle}>
            These terms shall be governed by and construed in accordance with the laws of the State of California, 
            without regard to its conflict of law provisions.
          </p>
        </div>

        <div style={sectionStyle}>
          <h2 style={headingStyle}>13. Contact</h2>
          <p style={paragraphStyle}>
            For questions about these Terms of Service, please contact us at:
          </p>
          <p style={{ ...paragraphStyle, color: '#00ff41' }}>
            help@prophecystack.ai
          </p>
        </div>

        {/* Footer */}
        <div
          style={{
            marginTop: '4rem',
            paddingTop: '2rem',
            borderTop: '1px solid rgba(0, 255, 65, 0.2)',
            fontSize: '0.85rem',
            textAlign: 'center',
            display: 'flex',
            flexDirection: 'column',
            gap: '1rem',
            alignItems: 'center',
          }}
        >
          <div style={{ display: 'flex', gap: '2rem', color: '#666' }}>
            <Link href="/privacy" style={{ color: '#666', textDecoration: 'underline' }}>
              Privacy Policy
            </Link>
            <Link href="/about" style={{ color: '#666', textDecoration: 'underline' }}>
              About
            </Link>
          </div>
          <p style={{ color: '#666' }}>© 2026 prophecystack.ai. All rights reserved.</p>
          <Link
            href="/"
            style={{
              color: '#00ff41',
              textDecoration: 'underline',
              fontSize: '0.9rem',
              border: '1px solid #00ff41',
              padding: '0.75rem 1.5rem',
              display: 'inline-block',
              transition: 'background 0.2s',
              cursor: 'pointer',
            }}
            onMouseEnter={(e) => {
              e.currentTarget.style.background = 'rgba(0, 255, 65, 0.1)';
            }}
            onMouseLeave={(e) => {
              e.currentTarget.style.background = 'transparent';
            }}
          >
            Back to Login →
          </Link>
        </div>
      </div>
    </div>
  );
}

