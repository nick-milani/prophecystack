# Prophecystack

An AI-native integration platform. You describe the connection you want, and a team of agents plans it, writes the code,
connects the APIs and tests it. Each finished automation is called a *prophecy*, and your guide is The Prophet, a floating
wireframe head with a past in the Berlin techno scene.

![The agent describing an alert pipeline it has just built](docs/images/agent.jpg)

> **Status: a finished experiment.** I built this between November 2025 and January 2026 and then set it aside. It is
> here to read and learn from. It is not maintained, and it should not be deployed as it stands (see
> [Known limits](#known-limits)).

## Why it exists

I'm a product manager, and I wanted to find out what one person could build by directing AI coding tools instead of writing
the code by hand. A small demo wouldn't have answered that, so I picked something with real weight: multiple tenants,
roles, encrypted credentials, separate environments, a web app, an iPhone app and a command line.

The timing shaped it. Models and the coding tools around them were changing from month to month, so the way I worked kept
changing too. What I took away:

- **Getting to a capable product was fast. Hardening it was not.** The last 20%, meaning isolation, access checks, tests and
  polish, still took real expertise, and that is where this project stops.
- **Specialists beat one agent that does everything.** One agent did everything passably. A router with focused
  specialists did better, and let me use small models for simple work and large ones for hard work.
- **Generate on demand instead of building a catalogue.** Rather than shipping thousands of connectors, the agent works out
  an API when someone asks for it. I called these
  [Genie Apps](https://nickjmilani.substack.com/p/inside-a-vibe-coded-enterprise-app).
- **Interface polish takes longer than you expect.** The mock-ups looked great, and the first builds drifted from them
  immediately.

## How it works

![A workflow: a trigger followed by its steps](docs/images/workflow.jpg)

1. A **router** reads each message and hands it to a specialist: an architect that plans, an integrator that connects
   APIs, a coder that writes steps, a reviewer that checks them, a system operator that diagnoses failures, or a guide
   that answers questions.
2. The specialists act through a shared set of typed tools: create a prophecy, add a step, connect an API, run a test.
3. A prophecy runs its steps in order, passing data along. Steps can be JavaScript, or plain instructions that an agent
   carries out in a real browser.
4. Runs start by hand, on a schedule or from a webhook, and go through a background worker.

| Folder | What it is |
| --- | --- |
| `prpht-app/` | Web app and API: Next.js, Prisma, PostgreSQL, Inngest worker |
| `prpht-app/src/lib/ai/claude-sdk/` | The agents, their prompts and tools |
| `prpht-app/src/lib/execution/` | Running steps, including browser control |
| `ps-app/ios/` | iPhone app and widget, in SwiftUI |
| `ps-cli/` | Command line, in TypeScript |

## Run it locally

You need Node 20 or later, Docker, and an Anthropic API key.

```bash
cd prpht-app
npm install
cp .env.example .env.local     # then fill in the required values
./start-db.sh
npx dotenv-cli -e .env.local -- npx prisma db push
npm run dev
```

## Known limits

- **Steps are not isolated.** JavaScript steps run inside the server process, so anyone who can write a step can reach
  whatever the server can. Real use would need separate containers or isolates.
- **Webhooks rely on an unguessable address** rather than a signature.
- **Mobile app connections aren't tied to one phone.** The links are signed and expire after 10 minutes, but a forwarded
  link could still connect someone else's account.
- **There is no automated test suite**, only type checks and a few scripts.

This is a cleaned snapshot: the original history, internal notes and one-off admin scripts were left out.

A personal project, not affiliated with or endorsed by my employer.
