// The questions on the paid internship application, shared by the form and its server check.
export const GENDERS = ['Female', 'Male', 'Non-binary', 'Prefer not to say', 'Other'] as const;
export const LEVELS = ['Undergraduate', 'Postgraduate', 'Other'] as const;
export const SKILLS = [
  'Microsoft Office (MS Word, Excel and PowerPoint)',
  'Graphic Design (Canva, Adobe Photoshop, Illustrator, etc.)',
  'UI/UX Design',
  'Software Development / Programming (Front-end, Back-end and Full-Stack Development)',
  'Artificial Intelligence and Digital Tools',
  'Data Analysis',
  'Digital Marketing and Social Media Management',
  'Video Editing and Content Creation',
  'Robotics and STEM',
  'IT Support, Computer Maintenance and Technical Operations (troubleshooting, hardware and software installation, repairs, networking and technical assistance)',
  'Programme Management, Coordination and Administrative Support (programme planning, event coordination, scheduling, documentation, reporting and record keeping)',
  'Facility Management and Operations (facility supervision, equipment management, maintenance and general centre operations)'
] as const;
export const OTHER_SKILL = 'Other';
export const YES_NO = ['Yes', 'No'] as const;
export const FACILITATING = ['Yes', 'No', 'I am willing to learn'] as const;
export const AVAILABILITY = ['Yes, I am available all three days.', 'No, I am available for at least two of the days.'] as const;
export const CONSENTS = {
  consentConduct: 'If selected, I agree to behave professionally and respectfully, especially with students, and to follow MPIITECH’s safeguarding and conduct rules.',
  consentData: 'I consent to MPIITECH collecting and using my information for recruitment and internship administration, in line with the Nigeria Data Protection Act 2023.',
  consentAccurate: 'I confirm that the information provided in this application is accurate and that I am willing to participate in the MPIITECH Paid Internship Programme if selected.'
} as const;
