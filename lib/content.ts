// Content model and defaults. Shared by the public site, the admin dashboard and the API.
// Safe to import from client components: no server-only code here.

export type Branding = {
  siteName: string;
  tagline: string;
  logoUrl: string;
  logoAlt: string;
  faviconUrl: string;
  heroImageUrl: string;
  heroImageAlt: string;
  heroCaption: string;
  heroCaptionLabel: string;
  topbarText: string;
  footerText: string;
  stickyHeader: boolean;
};

export type PageSeo = {
  title: string;
  description: string;
  focusKeyphrase: string;
  ogTitle: string;
  ogDescription: string;
  ogImageUrl: string;
  noindex: boolean;
};

export type SeoPageKey = 'home' | 'hire' | 'contact';

export type Seo = {
  siteUrl: string;
  titleSeparator: string;
  allowIndexing: boolean;
  defaultOgImageUrl: string;
  twitterHandle: string;
  googleVerification: string;
  bingVerification: string;
  pages: Record<SeoPageKey, PageSeo>;
  schema: {
    enabled: boolean;
    type: string;
    name: string;
    telephone: string;
    email: string;
    streetAddress: string;
    locality: string;
    region: string;
    country: string;
    sameAs: string[];
  };
};

export type CustomCode = { head: string; bodyStart: string; bodyEnd: string };

export const SKILL_ICONS = ['auto', 'computer', 'documents', 'internet', 'code', 'network', 'data', 'ai', 'security', 'design', 'book'] as const;
export type SkillIcon = typeof SKILL_ICONS[number];
export type PathwaySkill = { title: string; description: string; icon: SkillIcon };
export const PATHWAY_COLORS = ['auto', 'blue', 'green', 'purple', 'orange', 'teal', 'pink'] as const;
export type PathwayColor = typeof PATHWAY_COLORS[number];
export const PATHWAY_ART = ['auto', 'web', 'network', 'data', 'ai', 'general'] as const;
export type PathwayArt = typeof PATHWAY_ART[number];

export type Pathway = {
  id: string;
  title: string;
  description: string;
  details: string;
  skills: PathwaySkill[];
  image: string;
  imageAlt: string;
  color: PathwayColor;
  art: PathwayArt;
  featured: boolean;
  visible: boolean;
  notify: boolean;
  /** Open for applications: shows “Apply now” instead of the “Email me when this programme starts” form. */
  active: boolean;
  applyUrl: string;
  /** Online: “Apply now” goes to the form at `applyUrl` (or the portal’s). In person: it opens this site’s /how-to-apply/<id> page instead. */
  applyMethod: ApplyMethod;
  /** The in-person steps, one per line. Empty shows `DEFAULT_IN_PERSON_STEPS`. */
  howToApply: string;
  /** Shown on the how-to-apply page, e.g. “₦15,000” or “Free”. Empty: not shown. */
  fee: string;
  /** YYYY-MM-DD, Lagos. Empty: not shown. */
  startDate: string;
  /** YYYY-MM-DD, Lagos. Applications close at the end of this day; empty means no deadline. */
  deadline: string;
};

export const APPLY_METHODS = ['online', 'in-person'] as const;
export type ApplyMethod = typeof APPLY_METHODS[number];

/** The steps shown on a /how-to-apply page until the admin writes their own. */
export const DEFAULT_IN_PERSON_STEPS = [
  'Come to the centre and ask at the front desk for the enrollment form. If you go to one of our partner schools, you can also get the form from your school.',
  'Fill in the form with your parent or guardian. They must sign the consent section.',
  'Bring the completed form back to the front desk. We will take your photo there for your learner ID card.',
  'We will contact you, or your school, to tell you if you have a place and which days and times your group meets.'
].join('\n');

/** A pathway’s in-person steps as a list, blank lines dropped. */
export function inPersonSteps(p: Pick<Pathway, 'howToApply'>) {
  return (p.howToApply.trim() || DEFAULT_IN_PERSON_STEPS).split('\n').map(line => line.trim()).filter(Boolean);
}

export type FieldType = 'text' | 'email' | 'tel' | 'number' | 'date' | 'textarea' | 'select' | 'checkbox';

export type FormField = {
  id: string;
  key: string;
  label: string;
  type: FieldType;
  placeholder: string;
  help: string;
  required: boolean;
  visible: boolean;
  options: string[];
  width: 'half' | 'full';
  min?: number | null;
  max?: number | null;
  locked?: boolean;
};

export type FormSection = { id: string; title: string; fields: FormField[] };

export type FormId = 'enquiry' | 'contact';

export type FormDef = {
  id: FormId;
  eyebrow: string;
  title: string;
  intro: string;
  sections: FormSection[];
  consentText: string;
  submitLabel: string;
  successMessage: string;
  subject: string;
  recipients: string;
  checkDateOrder: boolean;
  autoReply: { enabled: boolean; subject: string; body: string };
};

export type ContactInfo = {
  eyebrow: string;
  heading: string;
  intro: string;
  address: string;
  phone: string;
  whatsapp: string;
  email: string;
  hours: string;
  showMap: boolean;
  mapEmbedUrl: string;
  /** The map frame's address, worked out from mapEmbedUrl when it is saved. */
  mapPin: string;
};

export type EmailTemplate = { enabled: boolean; subject: string; body: string };

/** Emails sent to subscribers. {programme}, {siteName} and {applyLink} are filled in when sending. */
export type SubscriberMessages = {
  programmeConfirm: EmailTemplate;
  newsletterConfirm: EmailTemplate;
  programmeNotice: EmailTemplate;
  applicationConfirm: EmailTemplate;
  internshipConfirm: EmailTemplate;
};

/** A job opening. `id` is its address: /careers/<id>. */
export type JobKind = 'job' | 'internship';
export type Job = {
  /** `internship` roles use the internship application form and their own inbox. `deadline` (YYYY-MM-DD, optional) closes the role automatically after that day. */
  kind: JobKind; deadline: string;
  /** Optional day applications open (YYYY-MM-DD); `announce` puts a banner on the home page while the role is open, with `announcement` replacing the automatic wording. */
  opens: string; announce: boolean; announcement: string;
  id: string; title: string; summary: string; image: string; imageAlt: string; open: boolean;
  location: string; benefits: string[]; about: string; overview: string; responsibilities: string[]; requirements: string[];
};
export type Careers = { eyebrow: string; heading: string; intro: string; closedNote: string; jobs: Job[]; /** Ids of the built-in roles this site has already shown, so a new built-in role appears once and a removed one stays removed. */ known: string[] };

export type SiteContent = {
  branding: Branding;
  seo: Seo;
  code: CustomCode;
  pathways: Pathway[];
  forms: Record<FormId, FormDef>;
  contact: ContactInfo;
  messages: SubscriberMessages;
  careers: Careers;
};

export type ContentKey = keyof SiteContent;
export const CONTENT_KEYS: ContentKey[] = ['branding', 'seo', 'code', 'pathways', 'forms', 'contact', 'messages', 'careers'];

export type EmailSettings = {
  fromName: string;
  fromEmail: string;
  recipients: string;
  apiKey: string;
};

const page = (p: Partial<PageSeo>): PageSeo => ({ title: '', description: '', focusKeyphrase: '', ogTitle: '', ogDescription: '', ogImageUrl: '', noindex: false, ...p });

const field = (f: Partial<FormField> & Pick<FormField, 'key' | 'label'>): FormField => ({
  id: f.key, type: 'text', placeholder: '', help: '', required: false, visible: true, options: [], width: 'half', min: null, max: null, ...f
});

export const DEFAULT_CONTENT: SiteContent = {
  branding: {
    siteName: 'MPIITECH',
    tagline: 'Learn, Build & Grow',
    logoUrl: '/logo.png',
    logoAlt: 'MPIITECH',
    faviconUrl: '/favicon.png',
    heroImageUrl: '/center.jpg',
    heroImageAlt: 'The MPIITECH training center in Modakeke at sunset',
    heroCaption: 'A place to learn. A community to grow.',
    heroCaptionLabel: 'MPIITECH Hub, Modakeke',
    topbarText: 'An initiative of MPI, USA & Canada',
    footerText: 'An initiative of MPI, USA & Canada.',
    stickyHeader: true
  },
  seo: {
    siteUrl: '',
    titleSeparator: '|',
    allowIndexing: true,
    defaultOgImageUrl: '/center.jpg',
    twitterHandle: '',
    googleVerification: '',
    bingVerification: '',
    pages: {
      home: page({
        title: '%%sitename%% %%sep%% %%tagline%%',
        description: 'Learn practical digital skills at MPIITECH in Modakeke, Osun State. Explore training programmes and enquire about center hire.',
        focusKeyphrase: 'digital skills Modakeke'
      }),
      hire: page({
        title: 'Hire a training center in Modakeke %%sep%% %%sitename%%',
        description: 'Hire the MPIITECH Hub in Modakeke for corporate training, school sessions, computer-based testing, and certification. Send an enquiry today.',
        focusKeyphrase: 'training center hire Modakeke'
      }),
      contact: page({
        title: 'Contact us %%sep%% %%sitename%%',
        description: 'Contact MPIITECH in Modakeke, Osun State. Send us a message, call, or visit the center for programme and center hire enquiries.',
        focusKeyphrase: 'contact MPIITECH'
      })
    },
    schema: {
      enabled: true,
      type: 'EducationalOrganization',
      name: 'MPIITECH',
      telephone: '',
      email: '',
      streetAddress: 'Inside Old Akosile Estate, Opposite Our Lady’s Girls High School',
      locality: 'Modakeke',
      region: 'Osun State',
      country: 'NG',
      sameAs: []
    }
  },
  code: { head: '', bodyStart: '', bodyEnd: '' },
  pathways: [
    {
      id: 'digital-foundations', title: 'Digital Foundations',
      description: 'Build confidence using a computer for school, work, and everyday life. A practical foundation for secondary school students and beginners.',
      details: '', image: '', imageAlt: '', color: 'auto', art: 'auto',
      skills: [
        { title: 'Computer parts, files, and folders', description: 'Learn the basic parts of a computer and how to manage your files.', icon: 'computer' },
        { title: 'Microsoft Office and productivity tools', description: 'Create documents, spreadsheets, and presentations with ease.', icon: 'documents' },
        { title: 'Using the internet and staying safe online', description: 'Explore the internet, find useful information, and learn how to stay safe.', icon: 'internet' },
        { title: 'An introduction to programming', description: 'Understand the basics of coding and start building simple projects.', icon: 'code' }
      ],
      featured: true, visible: true, notify: true, active: true, applyUrl: '', applyMethod: 'in-person', howToApply: '', fee: '', startDate: '', deadline: ''
    },
    {
      id: 'full-stack-web-development', title: 'Full-Stack Web Development',
      description: 'Explore how websites work, from what a visitor sees to the systems behind the page.',
      details: 'Learn the foundations of HTML, CSS, JavaScript, databases, and full-stack development through practical projects.', image: '', imageAlt: '', color: 'blue', art: 'web',
      skills: [
        { title: 'HTML & CSS', description: 'Build and style your own web pages.', icon: 'code' },
        { title: 'JavaScript', description: 'Make pages interactive with buttons, games, and forms.', icon: 'code' },
        { title: 'Databases', description: 'Store and organise the information behind a website.', icon: 'data' }
      ],
      featured: false, visible: true, notify: true, active: false, applyUrl: '', applyMethod: 'online', howToApply: '', fee: '', startDate: '', deadline: ''
    },
    {
      id: 'network-administration-security', title: 'Network Administration & Security',
      description: 'Develop skills to connect computers, support networks, and protect digital systems.',
      details: 'Explore computer networks, administration, troubleshooting, and the fundamentals of digital security.', image: '', imageAlt: '', color: 'green', art: 'network',
      skills: [
        { title: 'Computer Networks', description: 'See how computers connect and share information.', icon: 'network' },
        { title: 'System Administration', description: 'Set up, manage, and troubleshoot computers and users.', icon: 'computer' },
        { title: 'Cyber Security', description: 'Protect devices, data, and people from online threats.', icon: 'security' }
      ],
      featured: false, visible: true, notify: true, active: false, applyUrl: '', applyMethod: 'online', howToApply: '', fee: '', startDate: '', deadline: ''
    },
    {
      id: 'data-analytics-python', title: 'Data Analytics with Python',
      description: 'Learn how to work with data and turn information into useful insights.',
      details: 'Build skills in Python, data preparation, analysis, and communicating findings through practical exercises.', image: '', imageAlt: '', color: 'purple', art: 'data',
      skills: [
        { title: 'Python Basics', description: 'Write your first programs with a beginner-friendly language.', icon: 'code' },
        { title: 'Data Analysis', description: 'Clean, sort, and explore real data to find answers.', icon: 'data' },
        { title: 'Data Visualization', description: 'Turn numbers into clear charts and stories.', icon: 'data' }
      ],
      featured: false, visible: true, notify: true, active: false, applyUrl: '', applyMethod: 'online', howToApply: '', fee: '', startDate: '', deadline: ''
    },
    {
      id: 'ai-engineering', title: 'AI Engineering',
      description: 'Build the programming and practical AI skills to create useful intelligent applications and agents.',
      details: 'Explore programming foundations, AI applications, and practical projects that solve everyday problems.', image: '', imageAlt: '', color: 'orange', art: 'ai',
      skills: [
        { title: 'AI Fundamentals', description: 'Understand what AI is, how it learns, and how to use it responsibly.', icon: 'ai' },
        { title: 'Prompt Engineering', description: 'Give AI tools clear instructions to get useful results.', icon: 'ai' },
        { title: 'Build AI Projects', description: 'Create simple apps and assistants that solve real problems.', icon: 'code' }
      ],
      featured: false, visible: true, notify: true, active: false, applyUrl: '', applyMethod: 'online', howToApply: '', fee: '', startDate: '', deadline: ''
    }
  ],
  forms: {
    enquiry: {
      id: 'enquiry',
      eyebrow: 'Tell us what you need',
      title: 'Enquire about center hire',
      intro: 'Share a few details about your training or assessment. Tell us what you need, then we’ll confirm the capacity, arrangements, and pricing before a booking is agreed.',
      sections: [
        { id: 'contact', title: '1. Your organisation and contact', fields: [
          field({ key: 'organisation', label: 'Organisation / school name', required: true }),
          field({ key: 'name', label: 'Contact person', required: true, locked: true }),
          field({ key: 'email', label: 'Email address', type: 'email', required: true, locked: true }),
          field({ key: 'phone', label: 'Phone / WhatsApp number', type: 'tel', placeholder: 'e.g. +234…', required: true })
        ] },
        { id: 'purpose', title: '2. What will you use the center for?', fields: [
          field({ key: 'purpose', label: 'Training or assessment type', type: 'select', required: true, width: 'full', placeholder: 'Select a use',
            options: ['Corporate training', 'School training sessions', 'Computer-based testing', 'Certification programmes', 'Employee upskilling', 'Other'] }),
          field({ key: 'topic', label: 'Training topic / assessment name', placeholder: 'Tell us the subject or programme', required: true, width: 'full' })
        ] },
        { id: 'timing', title: '3. Group size and timing', fields: [
          field({ key: 'participants', label: 'Number of participants', type: 'number', required: true, min: 1, max: 10000, help: 'Attendance limit: capacity will be confirmed by the team.' }),
          field({ key: 'times', label: 'Preferred session times', placeholder: 'e.g. 9am–3pm, three Saturdays' }),
          field({ key: 'startDate', label: 'Preferred start date', type: 'date', required: true }),
          field({ key: 'endDate', label: 'Preferred end date', type: 'date', required: true }),
          field({ key: 'flexibleDates', label: 'My dates and/or session times are flexible.', type: 'checkbox', width: 'full' })
        ] },
        { id: 'support', title: '4. Equipment and support', fields: [
          field({ key: 'support', label: 'What support do you need?', type: 'select', required: true, placeholder: 'Select an arrangement',
            options: ['Single session', 'Multiple sessions', 'Weekly programme', 'Other'] }),
          field({ key: 'computers', label: 'Computer systems required', type: 'number', min: 0, max: 10000, help: 'Enter 0 if you will bring your own computers.' }),
          field({ key: 'equipment', label: 'Other equipment / access needs (optional)', type: 'textarea', width: 'full', placeholder: 'e.g. projector, sound system, internet, specific software, accessibility requirements' }),
          field({ key: 'budget', label: 'Budget range in NGN', placeholder: 'e.g. ₦100,000–₦150,000 (optional)' }),
          field({ key: 'notes', label: 'Anything else we should know? (optional)', type: 'textarea', width: 'full', placeholder: 'Learning goals, frequency, deadlines, or special arrangements' })
        ] }
      ],
      consentText: 'I agree that MPIITECH may use these details to respond to and manage my enquiry. This does not subscribe me to the newsletter.',
      submitLabel: 'Submit this enquiry',
      successMessage: 'Thank you! Your enquiry has been received. The MPIITECH team will contact you to discuss availability and next steps.',
      subject: 'MPIITECH — New center hire enquiry',
      recipients: '',
      checkDateOrder: true,
      autoReply: {
        enabled: false,
        subject: 'We received your center hire enquiry',
        body: 'Hello {name},\n\nThank you for your enquiry about hiring the MPIITECH Hub. Our team will review your request and contact you to confirm availability, arrangements, and pricing.\n\nMPIITECH'
      }
    },
    contact: {
      id: 'contact',
      eyebrow: 'Send us a message',
      title: 'How can we help?',
      intro: 'Ask about programmes, intakes, center hire, or anything else. We usually reply within two working days.',
      sections: [
        { id: 'details', title: '', fields: [
          field({ key: 'name', label: 'Your name', required: true, locked: true }),
          field({ key: 'email', label: 'Email address', type: 'email', required: true, locked: true }),
          field({ key: 'phone', label: 'Phone / WhatsApp number (optional)', type: 'tel', placeholder: 'e.g. +234…' }),
          field({ key: 'topic', label: 'What is this about?', type: 'select', required: true, placeholder: 'Select a topic',
            options: ['Programmes and intakes', 'Center hire', 'Learner portal', 'Partnerships', 'Something else'] }),
          field({ key: 'message', label: 'Message', type: 'textarea', required: true, width: 'full', placeholder: 'How can we help?' })
        ] }
      ],
      consentText: 'I agree that MPIITECH may use these details to respond to my message.',
      submitLabel: 'Send message',
      successMessage: 'Thank you! Your message has been sent. The MPIITECH team will get back to you soon.',
      subject: 'MPIITECH — New contact message',
      recipients: '',
      checkDateOrder: false,
      autoReply: {
        enabled: false,
        subject: 'Thanks for contacting MPIITECH',
        body: 'Hello {name},\n\nThank you for getting in touch. We have received your message and will reply as soon as we can.\n\nMPIITECH'
      }
    }
  },
  contact: {
    eyebrow: 'Contact us',
    heading: 'We’d love to hear from you.',
    intro: 'Questions about a programme, the next intake, or hiring the center? Send us a message or visit us in Modakeke.',
    address: 'Inside Old Akosile Estate,\nOpposite Our Lady’s Girls High School,\nModakeke, Osun State, Nigeria.',
    phone: '',
    whatsapp: '',
    email: '',
    hours: 'Monday – Friday: 9am – 5pm\nSaturday: by appointment',
    showMap: true,
    mapEmbedUrl: '',
    mapPin: ''
  },
  messages: {
    programmeConfirm: {
      enabled: true,
      subject: 'You’re on the list for {programme}',
      body: 'Hello,\n\nThank you for your interest in {programme} at {siteName}. You’re on the list, and we’ll email you as soon as applications open.\n\nYou’re receiving this because this email address was entered on our website. If that wasn’t you, you can ignore this message, or reply and we’ll remove it.\n\n{siteName}'
    },
    newsletterConfirm: {
      enabled: true,
      subject: 'Welcome to {siteName} updates',
      body: 'Hello,\n\nThank you for subscribing to updates from {siteName}. We’ll send you programme announcements, learning opportunities, and news from the center.\n\nYou’re receiving this because this email address was entered on our website. If that wasn’t you, or you change your mind, just reply and we’ll remove it.\n\n{siteName}'
    },
    programmeNotice: {
      enabled: true,
      subject: '{programme} is now open for applications',
      body: 'Hello,\n\nGood news! You asked us to let you know when {programme} starts at {siteName}. Applications are now open.\n\nApply here: {applyLink}\n\nPlaces may be limited, so we recommend applying soon. Reply to this email if you have any questions.\n\n{siteName}'
    },
    internshipConfirm: {
      enabled: true,
      subject: 'We received your internship application',
      body: 'Hello {name},\n\nThank you for applying to the {role} at {siteName}. We’ve received your application and our team will review it. If you’re shortlisted, we’ll contact you about the next steps.\n\nPlease don’t send a second application. If you need to correct something, just reply to this email.\n\n{siteName}'
    },
    applicationConfirm: {
      enabled: true,
      subject: 'We received your application for {role}',
      body: 'Hello {name},\n\nThank you for applying for the {role} position at {siteName}. We’ve received your application and our team will review it. If your profile matches what we’re looking for, we’ll contact you about the next steps.\n\nPlease don’t send a second application for the same role. If you need to correct something, just reply to this email.\n\n{siteName}'
    }
  },
  careers: {
    known: [],
    eyebrow: 'Careers',
    heading: 'Join our team.',
    intro: 'Help build the next generation of digital talent. Explore the open roles at the MPIITECH Hub in Modakeke and apply online.',
    closedNote: 'There are no open roles at the moment. Please check back soon, or contact us to let us know you’re interested.',
    jobs: [
      {
        kind: 'internship', deadline: '2026-12-25', opens: '', announce: true, announcement: '', id: 'paid-internship-programme', title: 'Paid Internship Programme', open: true,
        summary: 'Students: gain practical experience supporting technology education and innovation at the MPIITECH Hub. Selected interns receive stipends.',
        image: '/careers/internship.jpg', imageAlt: 'Three students smiling and working together on a laptop in the MPIITECH computer lab',
        location: 'MPIITECH Hub, Modakeke, Osun State',
        benefits: ['Stipend for selected interns', 'Practical, hands-on experience', 'Work alongside other talented people', 'Help shape technology education in your community'],
        about: 'MPIITECH invites applications from students with relevant digital, technical, creative and administrative skills who are interested in gaining practical experience while contributing to technology education, innovation and community development.',
        overview: 'Apply what you already know, develop practical skills, and contribute to the activities and learning initiatives of MPIITECH. Selected interns will receive stipends in recognition of their contributions.',
        responsibilities: ['Support the Digital Foundations programme, our first internship activities.', 'Contribute to other programmes and centre operations as MPIITECH expands.', 'Apply your existing knowledge and develop new practical skills.', 'Collaborate with other talented individuals on learning initiatives.'],
        requirements: ['A current student: undergraduate, postgraduate or other.', 'Relevant digital, technical, creative or administrative skills.', 'Able to take part on site at the MPIITECH Hub on Fridays, Saturdays and Sundays (at least two of the three days).', 'Willing to behave professionally and respectfully, especially with students, and to follow our safeguarding and conduct rules.']
      },
      {
        kind: 'job', deadline: '', opens: '', announce: false, announcement: '', id: 'program-coordinator', title: 'Program Coordinator', open: true,
        summary: 'Strategic leader overseeing programs, operations, teams, efficiency, and organizational growth.',
        image: '/careers/program-coordinator.jpg', imageAlt: 'Colleagues reviewing work together at computers',
        location: 'Modakeke, Osun State',
        benefits: ['Competitive salary', 'Leadership and management exposure', 'Career growth opportunities', 'Accommodation may be provided'],
        about: 'MPIITECH is a distinguished Technology and Innovation Hub and a flagship project of Modakeke Progressive International (MPI), USA, focused on building the next generation of leaders through innovation and technology empowerment.',
        overview: 'We are seeking a highly organized and proactive professional to oversee operations and ensure the effective delivery of programs and activities within the center.',
        responsibilities: ['Oversee the daily operations of the center.', 'Plan and coordinate training programs and schedules.', 'Supervise staff, instructors, and facility operations.', 'Build and manage partnerships with schools and organizations.', 'Monitor program performance and prepare reports.', 'Ensure efficient use of resources and facilities.'],
        requirements: ['Bachelor’s degree or equivalent experience in a relevant field.', 'Minimum of 3 years experience in operations or program management.', 'Strong leadership and organizational skills.', 'Excellent communication and coordination abilities.']
      },
      {
        kind: 'job', deadline: '', opens: '', announce: false, announcement: '', id: 'it-facility-technician', title: 'IT / Facility Technician', open: true,
        summary: 'Maintains IT systems and facilities ensuring smooth, reliable operations daily.',
        image: '/careers/it-facility-technician.jpg', imageAlt: 'A technician repairing a computer motherboard',
        location: 'Modakeke, Osun State',
        benefits: ['Competitive salary', 'Hands-on technical experience', 'Exposure to IT systems management', 'Accommodation may be provided'],
        about: 'MPIITECH is a distinguished Technology and Innovation Hub focused on providing cutting-edge digital learning and innovation programs within a well-maintained and technologically equipped environment.',
        overview: 'We are seeking a skilled and reliable technician to manage IT systems and ensure smooth operation of all facility infrastructure.',
        responsibilities: ['Install, maintain, and troubleshoot computers and IT systems.', 'Manage internet connectivity and network infrastructure.', 'Maintain CCTV and security systems.', 'Provide technical support during training sessions.', 'Oversee basic facility maintenance and equipment functionality.'],
        requirements: ['Diploma or degree in IT, Computer Science, or related field.', 'Experience with networking, hardware, and troubleshooting.', 'Strong problem-solving skills.', 'Basic knowledge of security systems is an advantage.']
      },
      {
        kind: 'job', deadline: '', opens: '', announce: false, announcement: '', id: 'computer-instructor', title: 'Computer Instructor', open: true,
        summary: 'Teaches computer skills, guides students, builds practical digital knowledge daily.',
        image: '/careers/computer-instructor.jpg', imageAlt: 'An instructor helping students at a computer',
        location: 'Modakeke, Osun State',
        benefits: ['Competitive salary', 'Teaching and facilitation experience', 'Professional development', 'Accommodation may be provided'],
        about: 'MPIITECH is a distinguished Technology and Innovation Hub focused on empowering individuals with essential digital skills, preparing them for success in the modern workforce.',
        overview: 'We are seeking dedicated and passionate instructors to deliver comprehensive, hands-on training in computer and digital skills.',
        responsibilities: ['Instruct students in Microsoft Word, Excel, PowerPoint, and various internet tools.', 'Conduct practical training sessions and assignments to enhance learning outcomes.', 'Teach introductory web programming, including HTML, CSS, and JavaScript.', 'Monitor and evaluate student progress to ensure effective learning.', 'Prepare detailed lesson plans and training materials.', 'Foster and maintain an engaging and interactive learning environment.', 'Knowledge of hardware concepts is a plus.'],
        requirements: ['Strong proficiency in computer applications.', 'Previous teaching or training experience is preferred.', 'Excellent communication and presentation skills.']
      },
      {
        kind: 'job', deadline: '', opens: '', announce: false, announcement: '', id: 'security-guard', title: 'Security Guard', open: true,
        summary: 'Ensure facility safety by monitoring premises and managing access control.',
        image: '/careers/security-guard.jpg', imageAlt: 'A security guard in a high-visibility vest',
        location: 'Modakeke, Osun State',
        benefits: ['Competitive salary', 'Stable work environment', 'Supportive team', 'Accommodation may be provided'],
        about: 'MPIITECH is a distinguished Technology and Innovation Hub dedicated to providing a safe and secure environment that supports learning and innovation.',
        overview: 'We are seeking a vigilant and reliable security guard to protect the center, its people and its equipment.',
        responsibilities: ['Monitor the premises and manage access control.', 'Keep a record of visitors and report incidents promptly.', 'Patrol the facility regularly to keep people and equipment safe.', 'Support staff and learners during events and training sessions.'],
        requirements: ['Alert, reliable and disciplined.', 'Previous security experience is an advantage.', 'Good communication skills.']
      },
      {
        kind: 'job', deadline: '', opens: '', announce: false, announcement: '', id: 'custodian-facility-support', title: 'Custodian (Facility Support)', open: true,
        summary: 'Maintains cleanliness, supports facility operations, ensures safe environment daily.',
        image: '/careers/custodian.jpg', imageAlt: 'A custodian mopping a corridor',
        location: 'Modakeke, Osun State',
        benefits: ['Competitive salary', 'Stable work environment', 'Supportive team', 'Accommodation may be provided'],
        about: 'MPIITECH is a distinguished Technology and Innovation Hub dedicated to maintaining a clean, safe, and conducive environment that supports learning and innovation.',
        overview: 'We are seeking a reliable and detail-oriented individual to maintain cleanliness and order across the facility.',
        responsibilities: ['Clean classrooms, offices, and common areas.', 'Maintain high hygiene standards across the facility.', 'Assist with setup for training sessions and events.', 'Ensure the environment remains safe and organized.'],
        requirements: ['Attention to detail.', 'Reliable and hardworking.', 'Previous cleaning or facility support experience is an advantage.']
      }
    ]
  }
};

/** The roles that shipped before `known` existed. */
export const LEGACY_JOB_IDS = ['program-coordinator', 'it-facility-technician', 'computer-instructor', 'security-guard', 'custodian-facility-support'];

/** Today's date in Lagos as YYYY-MM-DD. */
export const todayInLagos = (now = new Date()) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Lagos' }).format(now);

/** A role takes applications while it is switched on, its opening day (if any) has come and its deadline (if any) has not passed. Days are Lagos time; a role closes at the end of its deadline day. */
export const jobIsOpen = (job: Pick<Job, 'open' | 'deadline'> & { opens?: string }, now = new Date()) => job.open && (!job.opens || todayInLagos(now) >= job.opens) && (!job.deadline || todayInLagos(now) <= job.deadline);

/** Accepting applications: switched on, and its deadline (if any) has not passed. Closes at the end of the deadline day, Lagos time, like a job. */
export const pathwayIsOpen = (p: Pick<Pathway, 'active' | 'deadline'>, now = new Date()) => p.active && (!p.deadline || todayInLagos(now) <= p.deadline);

/** Whole days from today (Lagos) until a YYYY-MM-DD date; 0 on the day itself. */
export const daysUntil = (day: string, now = new Date()) => Math.round((Date.parse(`${day}T00:00:00Z`) - Date.parse(`${todayInLagos(now)}T00:00:00Z`)) / 86_400_000);

export function formatDeadline(day: string) {
  const date = new Date(`${day}T12:00:00Z`);
  return Number.isNaN(date.getTime()) ? day : new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }).format(date);
}

export const DEFAULT_EMAIL_SETTINGS: EmailSettings = { fromName: '', fromEmail: '', recipients: '', apiKey: '' };

const isPlainObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

/** Deep-merges stored data onto defaults so new fields keep working with older saved content. Arrays are replaced. */
export function withDefaults<T>(defaults: T, stored: unknown): T {
  if (stored === undefined || stored === null) return defaults;
  if (defaults === null || defaults === undefined) return stored as T;
  if (isPlainObject(defaults)) {
    if (!isPlainObject(stored)) return defaults;
    const out: Record<string, unknown> = { ...defaults };
    for (const [key, value] of Object.entries(stored)) out[key] = key in defaults ? withDefaults(defaults[key], value) : value;
    return out as T;
  }
  if (Array.isArray(defaults)) return (Array.isArray(stored) ? stored : defaults) as T;
  return (typeof stored === typeof defaults ? stored : defaults) as T;
}

export function slugify(text: string) {
  return text.toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60) || 'item';
}

/** Replaces Yoast-style variables in SEO titles and descriptions. */
export function seoVars(text: string, c: Pick<SiteContent, 'branding' | 'seo'>) {
  return text.replace(/%%sitename%%/g, c.branding.siteName).replace(/%%tagline%%/g, c.branding.tagline).replace(/%%sep%%/g, c.seo.titleSeparator || '|').replace(/\s+/g, ' ').trim();
}

export function splitList(value: string) {
  return value.split(/[,;\n]/).map(x => x.trim()).filter(Boolean);
}

export const visibleFields = (def: FormDef) => def.sections.flatMap(s => s.fields).filter(f => f.visible || f.locked);

/** Older saved content stored skills as plain strings. */
export function normaliseSkill(skill: unknown): PathwaySkill {
  if (typeof skill === 'string') return { title: skill, description: '', icon: 'auto' };
  const s = (skill ?? {}) as Partial<PathwaySkill>;
  return { title: String(s.title ?? ''), description: String(s.description ?? ''), icon: SKILL_ICONS.includes(s.icon as SkillIcon) ? s.icon as SkillIcon : 'auto' };
}

const ICON_KEYWORDS: [Exclude<SkillIcon, 'auto'>, RegExp][] = [
  ['security', /secur|safe|protect|cyber/i], ['internet', /internet|online|web brows|email/i], ['code', /program|cod|html|css|javascript|software|develop/i],
  ['documents', /office|word|excel|document|spreadsheet|presentation|productiv/i], ['network', /network|router|cabl|server/i],
  ['data', /data|analy|statist|chart|python/i], ['ai', /\bai\b|artificial|machine learning|agent/i], ['design', /design|graphic|ui|ux/i],
  ['computer', /computer|hardware|file|folder|typing|keyboard/i]
];
export function skillIcon(skill: PathwaySkill): Exclude<SkillIcon, 'auto'> {
  if (skill.icon !== 'auto') return skill.icon;
  return ICON_KEYWORDS.find(([, re]) => re.test(skill.title))?.[0] ?? 'book';
}

const ART_KEYWORDS: [Exclude<PathwayArt, 'auto'>, RegExp][] = [
  ['ai', /\bai\b|artificial|machine learning|intelligen/i], ['data', /data|analy|python|statist/i],
  ['network', /network|secur|cyber|cloud|system admin/i], ['web', /web|full.?stack|front.?end|back.?end|software|app|program|cod/i]
];
export function pathwayArt(p: Pick<Pathway, 'art' | 'title'>): Exclude<PathwayArt, 'auto'> {
  if (p.art !== 'auto' && PATHWAY_ART.includes(p.art)) return p.art;
  return ART_KEYWORDS.find(([, re]) => re.test(p.title))?.[0] ?? 'general';
}
const AUTO_COLORS: Exclude<PathwayColor, 'auto'>[] = ['blue', 'green', 'purple', 'orange'];
export function pathwayColor(p: Pick<Pathway, 'color'>, index: number): Exclude<PathwayColor, 'auto'> {
  return p.color !== 'auto' && PATHWAY_COLORS.includes(p.color) ? p.color : AUTO_COLORS[index % AUTO_COLORS.length];
}

/** Where the portal lives. NEXT_PUBLIC_PORTAL_URL overrides it, e.g. if the portal moves. */
export const DEFAULT_PORTAL_URL = 'https://portal.mpiitech.com';

/**
 * A page on the portal. Built from the setting's origin, so it works whether
 * NEXT_PUBLIC_PORTAL_URL was entered as the bare address or with a path on the
 * end; an empty or invalid setting falls back to DEFAULT_PORTAL_URL.
 */
export function portalPage(path: string): string {
  try { return new URL(path, new URL(process.env.NEXT_PUBLIC_PORTAL_URL || DEFAULT_PORTAL_URL).origin).toString(); }
  catch { return new URL(path, DEFAULT_PORTAL_URL).toString(); }
}

/**
 * Where “Apply now” goes: this site’s how-to-apply page for a programme taken
 * in person, else the pathway’s own link, else the portal’s application
 * form, else the contact page. The form, not the portal’s front door — that is
 * a sign-in screen, and somebody applying for the first time has nothing to
 * sign in with.
 */
export function applyLink(p: Pick<Pathway, 'id' | 'applyUrl' | 'applyMethod'>) {
  if (p.applyMethod === 'in-person') return `/how-to-apply/${p.id}`;
  return p.applyUrl || portalPage('/apply') || '/contact';
}

/** Fills {programme}, {role}, {siteName}, {applyLink} and {name} in a subscriber or applicant email. */
export function fillTemplate(text: string, values: { programme?: string; role?: string; siteName: string; applyLink?: string; name?: string }) {
  return text
    .replace(/\{role\}/g, values.role ?? '')
    .replace(/\{programme\}/g, values.programme ?? '')
    .replace(/\{siteName\}/g, values.siteName)
    .replace(/\{applyLink\}/g, values.applyLink ?? '')
    .replace(/\{name\}/g, values.name || 'there');
}
