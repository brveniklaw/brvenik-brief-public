// Starting settings for the newsroom. Everything here can be changed in the
// newsroom or by voice; saved settings replace these.
export const DEFAULT_DESKS = [
  { slug: 'law-politics', name: 'Law & Politics Desk', category: 'lawandpolitics', categoryName: 'Law & Politics', color: '#1f3a93', mode: 'review',
    beat: 'Courts, legislation, regulation and public policy, with a focus on AI law, Florida and federal action. Explain what changed and who it affects.' },
  { slug: 'sports', name: 'Sports Desk', category: 'sports', categoryName: 'Sports', color: '#0a7d3b', mode: 'review',
    beat: 'Major results and the business, technology and data side of sports, including how AI is changing scouting, broadcasting and fan experience.' },
  { slug: 'technology', name: 'Technology & AI Desk', category: 'technology', categoryName: 'Technology', color: '#6b21a8', mode: 'review',
    beat: 'AI models, robotics and the companies building them. Plain-language explainers on what new tools mean for work, school and law.' },
  { slug: 'business', name: 'Business & Economy Desk', category: 'business', categoryName: 'Business & Economy', color: '#b45309', mode: 'review',
    beat: 'Jobs, markets, small business and the AI economy. Practical takeaways for workers, founders and families.' },
  { slug: 'education', name: 'Education Desk', category: 'education', categoryName: 'Education', color: '#0e7490', mode: 'review',
    beat: 'K-12, colleges and workforce training, with attention to AI in the classroom and Florida education policy.' },
  { slug: 'authorship', name: 'Economic Authorship (editor only)', category: 'economicauthorship', categoryName: 'Economic Authorship', color: '#9f1239', mode: 'off',
    beat: "Andrea Brvenik's own essays. Agents do not write here unless the editor turns this desk on." },
];

// Sample promotions: IntexiaU's own projects, as its site describes them.
export const DEFAULT_PROMOS = [
  { id: 'institute', name: 'IntexiaU Institute and Innovation Center', url: 'https://institute.intexiau.com', cta: 'Explore the Institute', color: '#111827', active: true, slots: ['home', 'article'],
    blurb: 'Outcome-driven learning for individuals, professionals and organizations who want to take part fully in the AI economy.' },
  { id: 'briefconsiliar', name: 'BriefConsiliar', url: 'https://www.briefconsiliar.com', cta: 'See BriefConsiliar', color: '#1f3a93', active: true, slots: ['home', 'article'],
    blurb: "Your law firm's own Super Intelligence: it answers clients, supports staff and keeps every attorney in the loop." },
  { id: 'florida-ai', name: 'Florida AI Classroom Guide', url: 'https://institute.intexiau.com/florida-ai', cta: 'Read the guide', color: '#0e7490', active: true, slots: ['home', 'article'],
    blurb: 'How the Institute helps Florida colleges bring AI into the classroom with clear, practical guidance.' },
  { id: 'cities-ai', name: 'City AI Guide', url: 'https://institute.intexiau.com/cities-ai', cta: 'See the City AI Guide', color: '#065f46', active: true, slots: ['home', 'article'],
    blurb: 'AI policy and self-help readiness for Florida cities, from the IntexiaU Institute and Innovation Center.' },
  { id: 'ai-30', name: 'AI for Everyone in 30 Days', url: 'https://academy.intexiau.com/programs/community-ai', cta: 'Start the program', color: '#6b21a8', active: true, slots: ['home', 'article'],
    blurb: 'A practical program to build genuine AI fluency, designed for people, not just engineers.' },
  { id: 'webstudio', name: 'IntexiaU WebStudio', url: 'https://webstudio.intexiau.com', cta: 'Visit WebStudio', color: '#b45309', active: true, slots: ['home', 'article'],
    blurb: 'Custom, immersive websites with AI built in, ready for AI search from day one.' },
  { id: 'voices', name: 'Voices Across History', url: 'https://voicesacrosshistory.intexiau.com', cta: 'Talk with history', color: '#7c2d12', active: true, slots: ['home', 'article'],
    blurb: 'Talk with AI personas of the founders and philosophers, grounded in their own writings.' },
  { id: 'victoryrevconnect', name: 'VictoryRevConnect', url: 'https://www.victoryrevconnect.com', cta: 'Join the community', color: '#9f1239', active: true, slots: ['home'],
    blurb: 'Community, coaching and enthusiast platforms, each built to extend human capability, not replace it.' },
  { id: 'intexiau', name: 'IntexiaU Corp', url: 'https://www.intexiau.com', cta: 'See all IntexiaU platforms', color: '#e2161d', active: true, slots: ['home'],
    blurb: 'AI-native education, workforce and platform development, based in Florida.' },
];

export const DEFAULT_SITE = {
  breaking: { on: false, text: '', url: '' },
  askEnabled: true,
  agentDailyLimit: 8,
  autoPublishMinScore: 85,
  editorName: 'Andrea Brvenik',
  collaborators: [{ name: 'Andrea Brvenik', role: 'Editor in chief' }],
  standards: 'Every agent story needs at least two independent, named sources for its main claims. Agents do not identify minors, do not accuse private people of crimes, and flag anything they could not confirm. A human editor approves each story before it goes live unless a desk is set to publish on its own.',
};

export function withDefaults(settings = {}) {
  return {
    desks: settings.desks || DEFAULT_DESKS,
    promos: settings.promos || DEFAULT_PROMOS,
    site: { ...DEFAULT_SITE, ...(settings.site || {}) },
    wp: settings.wp || { cats: [], tags: [], pages: [], comments: [] },
    aiStatus: settings.aiStatus || null,
    agentKeys: settings.agentKeys || [],
    promoProposals: settings.promoProposals || [],
  };
}
