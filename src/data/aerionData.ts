export interface AerionMember {
  name: string;
  role: string;
  division?: string;
}

export interface AerionProject {
  name: string;
  summary: string;
  category: 'Messaging & Mesh' | 'Platforms' | 'Infrastructure & AI';
  highlight?: boolean;
}

export interface TeamSpecification {
  id: 'RED' | 'BLUE';
  title: string;
  focus: string;
  summary: string;
  departments: string[];
}

export interface PathMilestone {
  id: string;
  label: string;
  stepNumber: string;
}

export const CLICK_PATH_MILESTONES: PathMilestone[] = [
  { id: 'vision', label: 'Vision', stepNumber: '01' },
  { id: 'what-we-do', label: 'What We Do', stepNumber: '02' },
  { id: 'members', label: 'Members', stepNumber: '03' },
  { id: 'projects', label: 'Projects', stepNumber: '04' },
  { id: 'onebeat', label: 'OneBeat', stepNumber: '05' },
  { id: 'thanks', label: 'Thanks', stepNumber: '06' },
  { id: 'teams', label: 'Teams', stepNumber: '07' },
  { id: 'join', label: 'Join Us', stepNumber: '08' },
];

export const WHAT_WE_DO_ITEMS = [
  {
    number: '01',
    title: 'Imaginative Full-Stack Systems',
    body: 'We engineer software, web platforms, mobile applications, telecom infrastructure, and global-scale mesh applicative services designed to uplift households, districts, and nations.',
  },
  {
    number: '02',
    title: 'Low-Latency LTE & Offline Mesh',
    body: 'Our LTE services reduce latency across daily communication, enabling resilient offline messaging via Base Station Nodes (BSNs) and multi-band wireless networks.',
  },
  {
    number: '03',
    title: 'Customer-First Business ICT',
    body: 'We help organizations modernize operations and expand their customer base through practical ICT deployments that put people’s real needs first.',
  },
];

export const AERION_MEMBERS: AerionMember[] = [
  { name: 'Laker Leslie Jordan', role: 'Managing Director · Developer' },
  { name: 'Madolo Jefferson', role: 'Managing Director · Head, RychBIO Tech' },
  { name: 'Kimuli Jonathan', role: 'HR · Managing Director · Head Design Team', division: 'AERION Team Blue · Developer' },
  { name: 'Otono Steven', role: 'Managing Director', division: 'AERION Team Red · Developer' },
  { name: 'Lukwago Stanley', role: 'Developer' },
  { name: 'Okello Matthew Evens', role: 'Managing Director · Interactive AR & Creative Arts' },
  { name: 'Wanyang Titus Ceaser', role: 'Managing Director · Finance & Corporate Audit' },
  { name: 'Oyeerwot Moses', role: 'Managing Director · Infrastructure Developer & Forensic Retrace' },
  { name: 'Messiku Joan', role: 'Managing Director · Audio Design & Frameworks' },
];

export const AERION_PROJECTS: AerionProject[] = [
  { name: 'MACMAS', summary: 'Media Access Control Messaging Address System operating across decentralized nodes and peers.', category: 'Messaging & Mesh' },
  { name: 'MACSAT Lucy Protocol', summary: 'Orbital CubeSat messaging protocol engineered for wide-area relay communication.', category: 'Messaging & Mesh' },
  { name: 'MACMAS Academy', summary: 'Integrated school management platform built for academic operations and campus coordination.', category: 'Platforms' },
  { name: 'AERION Intranet Telecom', summary: 'Resilient local and regional mesh connectivity infrastructure.', category: 'Messaging & Mesh' },
  { name: 'MySpace', summary: 'Real-time video conferencing suite for distributed teams and classrooms.', category: 'Platforms' },
  { name: 'TimeCapsule', summary: 'Long-term storage and social media metrics archiving system.', category: 'Platforms' },
  { name: 'ZeroGravity', summary: 'High-availability distributed storage platform.', category: 'Infrastructure & AI' },
  { name: 'OneBeat', summary: 'Collaborative music discovery and streaming platform crafted by AERION & RychBIO devs.', category: 'Platforms', highlight: true },
  { name: 'BlackBlade', summary: 'Focused workflow organizer built for engineering sprints and task velocity.', category: 'Platforms' },
  { name: '3 Points', summary: 'Intelligent power management system for infrastructure continuity.', category: 'Infrastructure & AI' },
  { name: 'AERION Labs', summary: 'Core research and experimental hardware-software development centre.', category: 'Infrastructure & AI' },
  { name: 'Vision', summary: 'Smart CCTV monitoring and spatial security system.', category: 'Infrastructure & AI' },
  { name: 'AERION Sentinel', summary: 'Terminal-based systems diagnostics and defensive security program.', category: 'Infrastructure & AI' },
  { name: 'MasterControl', summary: 'Foundational intelligence layer coordinating AERION services.', category: 'Infrastructure & AI' },
];

export const ONEBEAT_DEVELOPERS: string[] = [
  'AERION Foundation',
  'Katumba Daxton Desire',
  'RychBIO Tech',
  'Katumba Malcom Christian',
  'Musiita Edwin',
  'Lukoma Jether Emmanuel',
  'Baguma Ryan',
  'Aine John Winston',
];

export const ONEBEAT_ORIGIN_STORY =
  'It was created when all of us OneBeat Devs during a night prep at Naalya SS sat down in the shelter and the idea just came.';

export const PEOPLE_TO_THANK: string[] = [
  'kartiknarang01',
  'arpitneewaliya',
  'talhash_pov',
  'vorixflox',
  'ashuuu_soft',
  'AnxiousHolly',
  'Jabbar_Digital',
  'soild_troll',
  'devfrom_hyd',
  'tanujDE3180',
  'AbisaiFredrick',
  'a_shimanski',
  'UtkarshSolves',
  'itslordjesper',
  'Ritanshu347',
  'amarxo333',
  'Thomas692540601',
  'aakashbuildsAI',
  'MicrosoftLearn',
  'andriidrok1',
  'pysnippet',
  'Openroot',
];

export const TEAM_SPECS: Record<'RED' | 'BLUE', TeamSpecification> = {
  RED: {
    id: 'RED',
    title: 'AERION Team Red',
    focus: 'Development, Engineering & Innovation',
    summary:
      "Responsible for building and improving AERION's products and core technical infrastructure.",
    departments: [
      'Software Development',
      'Systems Engineering',
      'Cybersecurity & Defensive Security',
      'Network Engineering',
    ],
  },
  BLUE: {
    id: 'BLUE',
    title: 'AERION Team Blue',
    focus: 'Operations, Intelligence & Strategy',
    summary:
      "Responsible for managing AERION's operations, research, coordination, and organizational growth.",
    departments: [
      'Technical Operations',
      'Intelligence & Research',
      'Technology Strategy',
      'Communications & Partnerships',
    ],
  },
};
