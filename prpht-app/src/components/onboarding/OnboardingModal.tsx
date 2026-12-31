'use client';

import { useState, useEffect, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import Image from 'next/image';
import { useOnboardingStore, useAgentStore } from '@/lib/store';
import toast from 'react-hot-toast';

interface UserInfo {
  email: string;
  username?: string | null;
  displayName?: string | null;
  agentContext?: string | null;
  isOnboarded?: boolean;
}

interface ProphecyTemplate {
  id: string;
  name: string;
  description: string;
  icon: string;
  difficulty: 'easy' | 'medium';
  requiresIntegration?: string;
}

const PROPHECY_TEMPLATES: ProphecyTemplate[] = [
  {
    id: 'tech-news-digest',
    name: 'Tech News Digest',
    description: 'AI searches the web for trending tech topics and sends you a daily email summary',
    icon: '📰',
    difficulty: 'easy',
  },
  {
    id: 'stripe-customer-alert',
    name: 'New Customer Alert',
    description: 'Get an email notification when a new customer signs up in Stripe',
    icon: '💳',
    difficulty: 'medium',
    requiresIntegration: 'stripe',
  },
  {
    id: 'crm-contact-enrichment',
    name: 'CRM Contact Enrichment',
    description: 'When a new contact is created in your CRM, auto-enrich with company research via AI',
    icon: '🎯',
    difficulty: 'medium',
    requiresIntegration: 'HubSpot (or other CRM)',
  },
  {
    id: 'custom',
    name: 'Ask The Prophet',
    description: "Tell me what you want to automate and I'll build it with you!",
    icon: '🔮',
    difficulty: 'easy',
  },
];

// Dynamic greetings that rotate
const GREETINGS = [
  'YOOO', 'HEYYY', 'Well well well', 'Holy smokes', 'BOOM',
];

const INTROS = [
  "I'm The Prophet - your guide to the integration fabric.",
  "They call me The Prophet. Welcome to YOUR integration fabric.",
  "The Prophet here, at your service!",
  "I'm The Prophet - part DJ, part developer, all floating head.",
];

const BACKSTORY_BITS = [
  "Back when I had a body, I was slinging code at Berghain afterparties...",
  "Before I was just a floating head, I used to spin records at Burning Man sunrise sets...",
  "I traded my turntables for APIs years ago, but the energy? Still there.",
  "Once upon a time I had legs. Used them to dance at Lightning in a Bottle. Now I dance through data pipelines.",
];

const CLOSERS = [
  "Let's build something FIRE! 🔥 Pick a template below or tell me what you want to automate.",
  "Ready to cook? 🔥 Grab a template or just tell me what's on your mind!",
  "Time to make some magic! Pick a template, or freestyle it - I'm here either way.",
  "Let's get you set up with your first prophecy! Template or custom - your call.",
];

function getWelcomeMessage(userInfo: UserInfo): string {
  // Priority: displayName > username > email prefix
  let displayName: string;
  if (userInfo.displayName && userInfo.displayName.trim() !== '') {
    displayName = userInfo.displayName.trim();
  } else if (userInfo.username && userInfo.username.trim() !== '') {
    displayName = userInfo.username.trim();
  } else {
    // Fall back to email prefix
    const name = userInfo.email.split('@')[0];
    // Clean up name - remove numbers, underscores, dots
    const cleanName = name.replace(/[._\d]/g, ' ').trim().split(' ')[0];
    displayName = cleanName.charAt(0).toUpperCase() + cleanName.slice(1).toLowerCase();
  }
  
  // Pick random elements for variety
  const greeting = GREETINGS[Math.floor(Math.random() * GREETINGS.length)];
  const intro = INTROS[Math.floor(Math.random() * INTROS.length)];
  const backstory = BACKSTORY_BITS[Math.floor(Math.random() * BACKSTORY_BITS.length)];
  const closer = CLOSERS[Math.floor(Math.random() * CLOSERS.length)];
  
  // Build highly personalized middle section based on agent context
  let personalSection = '';
  if (userInfo.agentContext) {
    const ctx = userInfo.agentContext.toLowerCase();
    const originalCtx = userInfo.agentContext;
    
    if (ctx.includes('startup') || ctx.includes('founder') || ctx.includes('ceo')) {
      personalSection = `\n\nA fellow startup warrior! I've seen my share of 4am deploys and pivot pivots. You get it. Let's automate the boring stuff so you can focus on the vision.`;
    } else if (ctx.includes('developer') || ctx.includes('engineer') || ctx.includes('coder')) {
      personalSection = `\n\nA code wizard joins the party! I can tell we're gonna vibe. No BS, just clean automations that actually work.`;
    } else if (ctx.includes('marketing') || ctx.includes('growth') || ctx.includes('demand')) {
      personalSection = `\n\nMarketing brain detected! Let's automate those campaigns and make the numbers GO UP. Dashboard alerts at 4am? I got you.`;
    } else if (ctx.includes('data') || ctx.includes('analytics') || ctx.includes('bi')) {
      personalSection = `\n\nData person! I LOVE data. Let's pipe some numbers around and make those dashboards sing!`;
    } else if (ctx.includes('product') || ctx.includes('pm')) {
      personalSection = `\n\nProduct mind! You probably have a thousand integration ideas already. Let's make them real.`;
    } else if (ctx.includes('ops') || ctx.includes('operations') || ctx.includes('devops')) {
      personalSection = `\n\nOps legend! You know the pain of manual processes. Let's automate everything.`;
    } else if (ctx.includes('sales') || ctx.includes('revenue') || ctx.includes('ae')) {
      personalSection = `\n\nSales warrior! Let's get those lead alerts and CRM automations flowing so you can close more deals.`;
    } else if (originalCtx.length > 10) {
      // They wrote something meaningful - reference it
      const snippet = originalCtx.length > 50 ? originalCtx.slice(0, 50) + '...' : originalCtx;
      personalSection = `\n\nI see you mentioned "${snippet}" - sounds like you've got specific ideas. LOVE IT. Let's make them happen.`;
    }
  }
  
  return `${greeting} ${displayName}! 🎉

${intro} ${backstory}${personalSection}

${closer}`;
}

export function OnboardingModal() {
  const router = useRouter();
  const { hasCompletedOnboarding, finishOnboarding, isOnboarding, startOnboarding } = useOnboardingStore();
  const { setMode, clearChat, setPendingMessage } = useAgentStore();
  const [userInfo, setUserInfo] = useState<UserInfo | null>(null);
  const [isCreating, setIsCreating] = useState(false);
  const [showModal, setShowModal] = useState(false);

  // Fetch user info on mount
  useEffect(() => {
    fetch('/api/user/me')
      .then(res => res.json())
      .then(data => {
        if (data.user) {
          setUserInfo({
            email: data.user.email,
            username: data.user.username,
            displayName: data.user.displayName,
            agentContext: data.user.agentContext,
            isOnboarded: data.user.isOnboarded,
          });
        }
      })
      .catch(console.error);
  }, []);

  // Show modal on first visit (if onboarding not completed)
  // Server state is the source of truth - trust the database over localStorage
  useEffect(() => {
    if (userInfo) {
      // Server is the source of truth for onboarding status
      const serverOnboarded = userInfo.isOnboarded === true;

      if (serverOnboarded) {
        // Server says user is onboarded - sync client state and don't show modal
        if (!hasCompletedOnboarding) {
          finishOnboarding(); // Sync localStorage to match server
        }
        return;
      }

      // Server says NOT onboarded - show the modal
      const timer = setTimeout(() => {
        setShowModal(true);
        startOnboarding();
      }, 500);
      return () => clearTimeout(timer);
    }
  }, [hasCompletedOnboarding, userInfo, startOnboarding, finishOnboarding]);

  const handleSkip = useCallback(() => {
    finishOnboarding();
    setShowModal(false);
    // Mark onboarding as complete on server too
    fetch('/api/user/onboarding', { 
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ completed: true, skipped: true }),
    }).catch(console.error);
    toast('You can restart the tutorial anytime from Settings', { icon: '💡' });
  }, [finishOnboarding]);

  // Handle escape key
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && showModal) {
        handleSkip();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [showModal, handleSkip]);

  const handleTemplateSelect = async (template: ProphecyTemplate) => {
    // Mark onboarding complete on server
    fetch('/api/user/onboarding', { 
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ completed: true, skipped: false }),
    }).catch(console.error);

    if (template.id === 'custom') {
      // Go to agent mode with a welcome message
      clearChat();
      setMode('agent');
      finishOnboarding();
      setShowModal(false);
      toast.success("Let's build something together!");
      return;
    }

    setIsCreating(true);
    
    try {
      // Switch to agent mode and send the template request
      clearChat();
      
      // Create specific, tested prompts with explicit code patterns
      let initialPrompt = '';
      switch (template.id) {
        case 'tech-news-digest':
          initialPrompt = `Create a prophecy called "Tech News Digest" with these EXACT steps:

**Step 1: Fetch Hacker News Stories** (no integration needed - public API)
Use the FREE Hacker News API to get top stories:
\`\`\`javascript
// Fetch top story IDs
const topStoriesResponse = await fetch('https://hacker-news.firebaseio.com/v0/topstories.json');
const storyIds = await topStoriesResponse.json();

// Get details for top 10 stories
const stories = await Promise.all(
  storyIds.slice(0, 10).map(async (id) => {
    const storyResponse = await fetch(\`https://hacker-news.firebaseio.com/v0/item/\${id}.json\`);
    return storyResponse.json();
  })
);

return stories.map(s => ({ title: s.title, url: s.url || \`https://news.ycombinator.com/item?id=\${s.id}\`, score: s.score, by: s.by }));
\`\`\`

**Step 2: Send Email**
Format the stories nicely in HTML and send:
\`\`\`javascript
const stories = getStepData('Fetch Hacker News Stories');

// Format stories as HTML email
const storiesHtml = stories.map((story, index) => {
  return \`
    <div style="margin-bottom: 20px; padding-bottom: 20px; border-bottom: 1px solid #e0e0e0;">
      <h3 style="margin: 0 0 8px 0; font-size: 18px; line-height: 1.4;">
        <a href="\${story.url}" style="color: #00ff41; text-decoration: none;">\${story.title}</a>
      </h3>
      <p style="margin: 4px 0; color: #666; font-size: 14px;">
        <span style="color: #999;">\${story.score || 0} points</span> • by \${story.by || 'Unknown'}
      </p>
    </div>
  \`;
}).join('');

const emailHtml = \`
  <!DOCTYPE html>
  <html>
    <head>
      <meta charset="utf-8">
      <meta name="viewport" content="width=device-width, initial-scale=1.0">
    </head>
    <body style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif; line-height: 1.6; color: #333; max-width: 600px; margin: 0 auto; padding: 20px; background: #f5f5f5;">
      <div style="background: #fff; padding: 30px; border-radius: 8px; box-shadow: 0 2px 4px rgba(0,0,0,0.1);">
        <h1 style="color: #333; margin-top: 0; font-size: 24px;">📰 Your Daily Tech News Digest</h1>
        <p style="color: #666; margin-bottom: 24px;">Top stories from Hacker News:</p>
        \${storiesHtml}
      </div>
    </body>
  </html>
\`;

await sendEmail({
  to: '${userInfo?.email}',
  subject: '📰 Your Daily Tech News Digest',
  html: emailHtml
});
return { sent: true, storyCount: stories.length };
\`\`\`

**IMPORTANT: Configure output mapping for mobile**
- Set outputStyle to 'list'
- Map items.label to the story title field
- Map items.sublabel to show score and author
- The URL should be clickable in the mobile list view

Add a SCHEDULE trigger to run daily at 8am. NO integrations needed - this uses free public APIs!`;
          break;
        case 'stripe-customer-alert':
          initialPrompt = `Create a prophecy called "New Stripe Customer Alert" with these steps:

**Step 1: Extract Customer Data**
Parse the Stripe webhook payload:
\`\`\`javascript
const customerName = trigger.data?.object?.name || 'Unknown';
const customerEmail = trigger.data?.object?.email || 'No email';
const customerId = trigger.data?.object?.id;
return { customerName, customerEmail, customerId };
\`\`\`

**Step 2: Send Alert Email**
\`\`\`javascript
const { customerName, customerEmail, customerId } = getStepData('Extract Customer Data');
await sendEmail({
  to: '${userInfo?.email}',
  subject: '🎉 New Stripe Customer: ' + customerName,
  body: \`New customer signup!\\n\\nName: \${customerName}\\nEmail: \${customerEmail}\\nStripe ID: \${customerId}\`
});
return { notified: true };
\`\`\`

Add a WEBHOOK trigger for Stripe's customer.created event. I'll need to connect my Stripe account - walk me through adding the integration!`;
          break;
        case 'crm-contact-enrichment':
          initialPrompt = `Create a prophecy called "CRM Contact Enrichment" with these steps:

**Step 1: Extract Contact Info**
Parse the CRM webhook:
\`\`\`javascript
const companyName = trigger.data?.properties?.company || trigger.data?.company || 'Unknown Company';
const contactEmail = trigger.data?.properties?.email || trigger.data?.email;
const contactName = trigger.data?.properties?.firstname || trigger.data?.name || 'Contact';
return { companyName, contactEmail, contactName };
\`\`\`

**Step 2: Research Company with AI**
Use callAI with web search:
\`\`\`javascript
const { companyName, contactName } = getStepData('Extract Contact Info');
const aiResult = await callAI({
  prompt: \`Research this company and provide a brief summary for sales outreach: "\${companyName}". Include: what they do, approximate size, industry, and any recent news. Keep it concise (3-4 bullet points).\`,
  webSearch: true,
  maxTokens: 500
});
return { enrichedData: aiResult.text, companyName, contactName };
\`\`\`

**Step 3: Send Enrichment Report**
\`\`\`javascript
const { enrichedData, companyName, contactName } = getStepData('Research Company with AI');
await sendEmail({
  to: '${userInfo?.email}',
  subject: '🎯 Lead Enriched: ' + contactName + ' @ ' + companyName,
  body: \`New lead enrichment report:\\n\\n\${enrichedData}\`
});
return { sent: true };
\`\`\`

Add a WEBHOOK trigger for HubSpot contact creation. I'll need to connect my HubSpot account - walk me through it! (HubSpot has a free CRM tier)`;
          break;
      }

      // Set as pending message - AgentView will auto-submit when it loads
      setPendingMessage(initialPrompt);

      // Go to agent mode
      setMode('agent');
      finishOnboarding();
      setShowModal(false);
      
      toast.success(`Let's build "${template.name}"!`);
    } catch (error) {
      console.error('Failed to create prophecy:', error);
      toast.error('Something went wrong. Try again!');
    } finally {
      setIsCreating(false);
    }
  };

  if (!showModal || !userInfo) {
    return null;
  }

  return (
    <div
      style={{
        position: 'fixed',
        top: 0,
        left: 0,
        right: 0,
        bottom: 0,
        background: 'rgba(0, 0, 0, 0.9)',
        backdropFilter: 'blur(8px)',
        zIndex: 9999,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '1rem',
      }}
    >
      <div
        style={{
          background: 'linear-gradient(145deg, #1a1a2e 0%, #0d0d15 100%)',
          border: '1px solid rgba(0, 255, 65, 0.3)',
          borderRadius: '16px',
          maxWidth: '700px',
          width: '100%',
          maxHeight: '90vh',
          overflow: 'auto',
          boxShadow: '0 0 60px rgba(0, 255, 65, 0.15)',
        }}
      >
        {/* Header with Prophet head */}
        <div
          style={{
            padding: '1.5rem 2rem 1rem',
            borderBottom: '1px solid rgba(0, 255, 65, 0.1)',
            display: 'flex',
            alignItems: 'center',
            gap: '1rem',
          }}
        >
          {/* Prophet Head Image - same as agent mode */}
          <div
            style={{
              width: '80px',
              height: '80px',
              flexShrink: 0,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              overflow: 'visible',
            }}
          >
            <Image
              src="/head-wireframe.png"
              alt="The Prophet"
              width={100}
              height={100}
              style={{
                width: '100px',
                height: '100px',
                objectFit: 'contain',
                filter: 'brightness(1.1) drop-shadow(0 0 15px rgba(0,255,65,0.5))',
              }}
            />
          </div>
          <div>
            <h1
              style={{
                fontFamily: 'ui-monospace, monospace',
                fontSize: '1.25rem',
                color: '#00ff41',
                margin: 0,
                letterSpacing: '0.05em',
              }}
            >
              &gt; THE PROPHET
            </h1>
            <p style={{ 
              color: '#9a9ab5', 
              margin: '0.25rem 0 0 0', 
              fontSize: '0.85rem' 
            }}>
              Your guide to the integration fabric
            </p>
          </div>
        </div>

        {/* Prophet's message */}
        <div
          style={{
            padding: '1.5rem 2rem',
            borderBottom: '1px solid rgba(0, 255, 65, 0.1)',
          }}
        >
          <div
            style={{
              background: 'rgba(0, 255, 65, 0.05)',
              border: '1px solid rgba(0, 255, 65, 0.2)',
              borderRadius: '12px',
              padding: '1.25rem',
            }}
          >
            <p
              style={{
                color: '#f2f2ff',
                fontSize: '0.95rem',
                lineHeight: 1.7,
                margin: 0,
                whiteSpace: 'pre-line',
              }}
            >
              {getWelcomeMessage(userInfo)}
            </p>
          </div>
        </div>

        {/* Prophecy Templates */}
        <div style={{ padding: '1.5rem 2rem' }}>
          <h2
            style={{
              fontSize: '0.85rem',
              textTransform: 'uppercase',
              letterSpacing: '0.1em',
              color: '#9a9ab5',
              marginBottom: '1rem',
            }}
          >
            Choose Your First Prophecy
          </h2>

          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))',
              gap: '1rem',
            }}
          >
            {PROPHECY_TEMPLATES.map((template) => (
              <button
                key={template.id}
                onClick={() => handleTemplateSelect(template)}
                disabled={isCreating}
                style={{
                  background: template.id === 'custom' 
                    ? 'linear-gradient(135deg, rgba(0, 255, 65, 0.15) 0%, rgba(0, 255, 65, 0.05) 100%)'
                    : 'rgba(255, 255, 255, 0.03)',
                  border: template.id === 'custom'
                    ? '1px solid rgba(0, 255, 65, 0.4)'
                    : '1px solid rgba(255, 255, 255, 0.1)',
                  borderRadius: '12px',
                  padding: '1.25rem',
                  textAlign: 'left',
                  cursor: isCreating ? 'wait' : 'pointer',
                  transition: 'all 0.2s ease',
                  opacity: isCreating ? 0.6 : 1,
                }}
                onMouseEnter={(e) => {
                  if (!isCreating) {
                    e.currentTarget.style.borderColor = 'rgba(0, 255, 65, 0.5)';
                    e.currentTarget.style.background = template.id === 'custom'
                      ? 'linear-gradient(135deg, rgba(0, 255, 65, 0.2) 0%, rgba(0, 255, 65, 0.1) 100%)'
                      : 'rgba(0, 255, 65, 0.08)';
                    e.currentTarget.style.transform = 'translateY(-2px)';
                  }
                }}
                onMouseLeave={(e) => {
                  e.currentTarget.style.borderColor = template.id === 'custom'
                    ? 'rgba(0, 255, 65, 0.4)'
                    : 'rgba(255, 255, 255, 0.1)';
                  e.currentTarget.style.background = template.id === 'custom'
                    ? 'linear-gradient(135deg, rgba(0, 255, 65, 0.15) 0%, rgba(0, 255, 65, 0.05) 100%)'
                    : 'rgba(255, 255, 255, 0.03)';
                  e.currentTarget.style.transform = 'translateY(0)';
                }}
              >
                <div style={{ display: 'flex', alignItems: 'flex-start', gap: '0.75rem' }}>
                  <span style={{ fontSize: '1.5rem' }}>{template.icon}</span>
                  <div style={{ flex: 1 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.25rem' }}>
                      <h3
                        style={{
                          color: template.id === 'custom' ? '#00ff41' : '#f2f2ff',
                          fontSize: '1rem',
                          fontWeight: 600,
                          margin: 0,
                        }}
                      >
                        {template.name}
                      </h3>
                      {template.requiresIntegration && (
                        <span
                          style={{
                            fontSize: '0.65rem',
                            padding: '0.15rem 0.4rem',
                            background: 'rgba(255, 186, 10, 0.15)',
                            color: '#ffba0a',
                            borderRadius: '4px',
                          }}
                        >
                          needs {template.requiresIntegration}
                        </span>
                      )}
                    </div>
                    <p
                      style={{
                        color: '#9a9ab5',
                        fontSize: '0.85rem',
                        margin: 0,
                        lineHeight: 1.5,
                      }}
                    >
                      {template.description}
                    </p>
                  </div>
                </div>
              </button>
            ))}
          </div>
        </div>

        {/* Footer */}
        <div
          style={{
            padding: '1rem 2rem 1.5rem',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            borderTop: '1px solid rgba(0, 255, 65, 0.1)',
          }}
        >
          <button
            onClick={handleSkip}
            style={{
              background: 'transparent',
              border: 'none',
              color: '#6b7280',
              fontSize: '0.85rem',
              cursor: 'pointer',
              padding: '0.5rem',
            }}
            onMouseEnter={(e) => {
              e.currentTarget.style.color = '#9a9ab5';
            }}
            onMouseLeave={(e) => {
              e.currentTarget.style.color = '#6b7280';
            }}
          >
            Skip for now →
          </button>
          <span style={{ fontSize: '0.75rem', color: '#4b5563' }}>
            Press ESC to skip • You can restart from Settings
          </span>
        </div>
      </div>
    </div>
  );
}

