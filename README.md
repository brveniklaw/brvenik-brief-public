# The Brvenik Brief: AI-native newsroom

The Brief's public site and its newsroom, on Vercel.

## How it fits together
- **Public pages** (`api/page.mjs`): every page is drawn from the newsroom's published stories with the templates in `site/render.mjs`. Until the WordPress stories are copied in, readers get the live preview (`site/assets/app.mjs`), which draws WordPress and newsroom stories in the browser.
- **Newsroom** (`/newsroom/`, `site/newsroom/`, `api/newsroom.mjs`): approvals, writing and editing with images and video, desks, promotions, reader reports, settings, and voice or typed commands. It answers only on Vercel's protected team addresses, never on a public custom domain.
- **Agent desks** (`lib/agent.mjs`): research with live web search, write, fact-check against the research, draw a cover, then file for approval (or publish when a desk is set to auto and the check passes). Every step goes into the story's "How this story was made" box.
- **Commands** (`lib/command.mjs`): Claude reads a spoken or typed request and uses newsroom actions as tools.
- **Ask the Brief** (`api/ask.mjs`) and **Report an error** (`api/feedback.mjs`) for readers.
- **Data** (`supabase/functions/brief-api`): a Supabase Edge Function in the free `brvenik-brief` project. It accepts only this Vercel project's OIDC tokens and keeps stories, settings, activity, reader reports and uploaded media.
- **AI**: through Vercel AI Gateway with the deployment's OIDC token (`BRIEF_AI=direct` uses `ANTHROPIC_API_KEY` instead).

Nothing here changes the WordPress site or brvenikbrief.com.
