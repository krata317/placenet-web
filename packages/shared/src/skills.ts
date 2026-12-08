/**
 * The platform's skill catalogue.
 *
 * Skills are product vocabulary, not customer data: the same 200 names are
 * offered to every student and every recruiter, nobody can add to them, and a
 * student's saved skills are only meaningful if the list is identical on every
 * deployment. They therefore live here, in code, as the single source of truth
 * — there is no table to seed and no file to import.
 *
 * Each id is permanent. It is what `student_skills` and `request_skills` store,
 * so renaming the display name of a skill never disturbs saved data. Adding a
 * skill is safe; removing one leaves old rows pointing at an id this list no
 * longer knows, which readers simply drop.
 */
export interface SkillDefinition {
  /** Permanent identifier; this is what the database stores. */
  readonly id: string;
  /** What people read and search for. Safe to reword. */
  readonly name: string;
}

export const SKILL_CATALOGUE: readonly SkillDefinition[] = [
  // Communication and people
  { id: 'verbal-communication', name: 'Verbal Communication' },
  { id: 'written-communication', name: 'Written Communication' },
  { id: 'active-listening', name: 'Active Listening' },
  { id: 'public-speaking', name: 'Public Speaking' },
  { id: 'presentation-skills', name: 'Presentation Skills' },
  { id: 'business-communication', name: 'Business Communication' },
  { id: 'professional-email-writing', name: 'Professional Email Writing' },
  { id: 'negotiation', name: 'Negotiation' },
  { id: 'persuasion', name: 'Persuasion' },
  { id: 'interpersonal-communication', name: 'Interpersonal Communication' },
  { id: 'cross-cultural-communication', name: 'Cross-Cultural Communication' },
  { id: 'conflict-resolution', name: 'Conflict Resolution' },
  { id: 'networking', name: 'Networking' },
  { id: 'storytelling', name: 'Storytelling' },
  { id: 'technical-writing', name: 'Technical Writing' },
  { id: 'report-writing', name: 'Report Writing' },
  { id: 'interview-skills', name: 'Interview Skills' },
  { id: 'client-communication', name: 'Client Communication' },
  { id: 'team-collaboration', name: 'Team Collaboration' },
  { id: 'giving-and-receiving-feedback', name: 'Giving and Receiving Feedback' },

  // Thinking and reasoning
  { id: 'critical-thinking', name: 'Critical Thinking' },
  { id: 'analytical-thinking', name: 'Analytical Thinking' },
  { id: 'problem-solving', name: 'Problem-Solving' },
  { id: 'logical-reasoning', name: 'Logical Reasoning' },
  { id: 'decision-making', name: 'Decision-Making' },
  { id: 'creative-thinking', name: 'Creative Thinking' },
  { id: 'strategic-thinking', name: 'Strategic Thinking' },
  { id: 'research-skills', name: 'Research Skills' },
  { id: 'data-interpretation', name: 'Data Interpretation' },
  { id: 'root-cause-analysis', name: 'Root Cause Analysis' },
  { id: 'attention-to-detail', name: 'Attention to Detail' },
  { id: 'systems-thinking', name: 'Systems Thinking' },
  { id: 'design-thinking', name: 'Design Thinking' },
  { id: 'lateral-thinking', name: 'Lateral Thinking' },
  { id: 'risk-assessment', name: 'Risk Assessment' },
  { id: 'troubleshooting', name: 'Troubleshooting' },
  { id: 'hypothesis-testing', name: 'Hypothesis Testing' },
  { id: 'information-evaluation', name: 'Information Evaluation' },
  { id: 'independent-thinking', name: 'Independent Thinking' },
  { id: 'adaptability', name: 'Adaptability' },

  // Software engineering
  { id: 'python-programming', name: 'Python Programming' },
  { id: 'java-programming', name: 'Java Programming' },
  { id: 'javascript-programming', name: 'JavaScript Programming' },
  { id: 'c-programming', name: 'C Programming' },
  { id: 'cpp-programming', name: 'C++ Programming' },
  { id: 'csharp-programming', name: 'C# Programming' },
  { id: 'typescript', name: 'TypeScript' },
  { id: 'html', name: 'HTML' },
  { id: 'css', name: 'CSS' },
  { id: 'sql', name: 'SQL' },
  { id: 'data-structures-and-algorithms', name: 'Data Structures and Algorithms' },
  { id: 'object-oriented-programming', name: 'Object-Oriented Programming' },
  { id: 'software-development', name: 'Software Development' },
  { id: 'frontend-development', name: 'Frontend Development' },
  { id: 'backend-development', name: 'Backend Development' },
  { id: 'full-stack-development', name: 'Full-Stack Development' },
  { id: 'mobile-app-development', name: 'Mobile App Development' },
  { id: 'api-development-and-integration', name: 'API Development and Integration' },
  { id: 'git-and-github', name: 'Git and GitHub' },
  { id: 'software-testing-and-debugging', name: 'Software Testing and Debugging' },

  // Data and analytics
  { id: 'data-analysis', name: 'Data Analysis' },
  { id: 'data-visualization', name: 'Data Visualization' },
  { id: 'data-cleaning', name: 'Data Cleaning' },
  { id: 'statistical-analysis', name: 'Statistical Analysis' },
  { id: 'microsoft-excel', name: 'Microsoft Excel' },
  { id: 'advanced-excel', name: 'Advanced Excel' },
  { id: 'power-bi', name: 'Power BI' },
  { id: 'tableau', name: 'Tableau' },
  { id: 'data-mining', name: 'Data Mining' },
  { id: 'exploratory-data-analysis-eda', name: 'Exploratory Data Analysis (EDA)' },
  { id: 'database-management', name: 'Database Management' },
  { id: 'data-modeling', name: 'Data Modeling' },
  { id: 'data-warehousing', name: 'Data Warehousing' },
  { id: 'predictive-analytics', name: 'Predictive Analytics' },
  { id: 'business-intelligence', name: 'Business Intelligence' },
  { id: 'probability-and-statistics', name: 'Probability and Statistics' },
  { id: 'machine-learning-fundamentals', name: 'Machine Learning Fundamentals' },
  { id: 'big-data-technologies', name: 'Big Data Technologies' },
  { id: 'dashboard-development', name: 'Dashboard Development' },
  { id: 'data-driven-decision-making', name: 'Data-Driven Decision-Making' },

  // Artificial intelligence
  { id: 'artificial-intelligence-ai-literacy', name: 'Artificial Intelligence (AI) Literacy' },
  { id: 'generative-ai', name: 'Generative AI' },
  { id: 'prompt-engineering', name: 'Prompt Engineering' },
  { id: 'large-language-models-llms', name: 'Large Language Models (LLMs)' },
  { id: 'ai-assisted-productivity', name: 'AI-Assisted Productivity' },
  { id: 'ai-automation', name: 'AI Automation' },
  { id: 'ai-agent-development', name: 'AI Agent Development' },
  { id: 'machine-learning', name: 'Machine Learning' },
  { id: 'deep-learning', name: 'Deep Learning' },
  { id: 'natural-language-processing-nlp', name: 'Natural Language Processing (NLP)' },
  { id: 'computer-vision', name: 'Computer Vision' },
  { id: 'retrieval-augmented-generation-rag', name: 'Retrieval-Augmented Generation (RAG)' },
  { id: 'ai-model-evaluation', name: 'AI Model Evaluation' },
  { id: 'ai-integration', name: 'AI Integration' },
  { id: 'ai-ethics-and-responsible-ai', name: 'AI Ethics and Responsible AI' },
  { id: 'workflow-automation', name: 'Workflow Automation' },
  { id: 'robotic-process-automation-rpa', name: 'Robotic Process Automation (RPA)' },
  { id: 'internet-of-things-iot', name: 'Internet of Things (IoT)' },
  { id: 'blockchain-fundamentals', name: 'Blockchain Fundamentals' },
  { id: 'emerging-technology-research', name: 'Emerging Technology Research' },

  // Cloud, systems and security
  { id: 'cloud-computing', name: 'Cloud Computing' },
  { id: 'amazon-web-services-aws', name: 'Amazon Web Services (AWS)' },
  { id: 'microsoft-azure', name: 'Microsoft Azure' },
  { id: 'google-cloud-platform-gcp', name: 'Google Cloud Platform (GCP)' },
  { id: 'linux-administration', name: 'Linux Administration' },
  { id: 'operating-systems', name: 'Operating Systems' },
  { id: 'computer-networking', name: 'Computer Networking' },
  { id: 'network-security', name: 'Network Security' },
  { id: 'cybersecurity-fundamentals', name: 'Cybersecurity Fundamentals' },
  { id: 'ethical-hacking', name: 'Ethical Hacking' },
  { id: 'penetration-testing', name: 'Penetration Testing' },
  { id: 'vulnerability-assessment', name: 'Vulnerability Assessment' },
  { id: 'information-security', name: 'Information Security' },
  { id: 'identity-and-access-management', name: 'Identity and Access Management' },
  { id: 'devops', name: 'DevOps' },
  { id: 'docker', name: 'Docker' },
  { id: 'kubernetes', name: 'Kubernetes' },
  { id: 'ci-cd-pipelines', name: 'CI/CD Pipelines' },
  { id: 'system-administration', name: 'System Administration' },
  { id: 'it-troubleshooting', name: 'IT Troubleshooting' },

  // Business and operations
  { id: 'project-management', name: 'Project Management' },
  { id: 'product-management', name: 'Product Management' },
  { id: 'business-analysis', name: 'Business Analysis' },
  { id: 'business-strategy', name: 'Business Strategy' },
  { id: 'business-development', name: 'Business Development' },
  { id: 'operations-management', name: 'Operations Management' },
  { id: 'strategic-planning', name: 'Strategic Planning' },
  { id: 'market-research', name: 'Market Research' },
  { id: 'competitive-analysis', name: 'Competitive Analysis' },
  { id: 'customer-relationship-management-crm', name: 'Customer Relationship Management (CRM)' },
  { id: 'stakeholder-management', name: 'Stakeholder Management' },
  { id: 'resource-management', name: 'Resource Management' },
  { id: 'supply-chain-management', name: 'Supply Chain Management' },
  { id: 'process-optimization', name: 'Process Optimization' },
  { id: 'entrepreneurship', name: 'Entrepreneurship' },
  { id: 'financial-literacy', name: 'Financial Literacy' },
  { id: 'budgeting-and-forecasting', name: 'Budgeting and Forecasting' },
  { id: 'business-planning', name: 'Business Planning' },
  { id: 'change-management', name: 'Change Management' },
  { id: 'performance-management', name: 'Performance Management' },

  // Marketing and growth
  { id: 'digital-marketing', name: 'Digital Marketing' },
  { id: 'search-engine-optimization-seo', name: 'Search Engine Optimization (SEO)' },
  { id: 'search-engine-marketing-sem', name: 'Search Engine Marketing (SEM)' },
  { id: 'social-media-marketing', name: 'Social Media Marketing' },
  { id: 'content-marketing', name: 'Content Marketing' },
  { id: 'email-marketing', name: 'Email Marketing' },
  { id: 'affiliate-marketing', name: 'Affiliate Marketing' },
  { id: 'influencer-marketing', name: 'Influencer Marketing' },
  { id: 'brand-management', name: 'Brand Management' },
  { id: 'copywriting', name: 'Copywriting' },
  { id: 'content-creation', name: 'Content Creation' },
  { id: 'graphic-design', name: 'Graphic Design' },
  { id: 'video-editing', name: 'Video Editing' },
  { id: 'photography', name: 'Photography' },
  { id: 'marketing-analytics', name: 'Marketing Analytics' },
  { id: 'google-analytics', name: 'Google Analytics' },
  { id: 'paid-advertising', name: 'Paid Advertising' },
  { id: 'lead-generation', name: 'Lead Generation' },
  { id: 'sales-strategy', name: 'Sales Strategy' },
  { id: 'customer-acquisition', name: 'Customer Acquisition' },

  // Design and user experience
  { id: 'ui-design', name: 'UI Design' },
  { id: 'ux-design', name: 'UX Design' },
  { id: 'user-research', name: 'User Research' },
  { id: 'wireframing', name: 'Wireframing' },
  { id: 'prototyping', name: 'Prototyping' },
  { id: 'figma', name: 'Figma' },
  { id: 'adobe-photoshop', name: 'Adobe Photoshop' },
  { id: 'adobe-illustrator', name: 'Adobe Illustrator' },
  { id: 'adobe-premiere-pro', name: 'Adobe Premiere Pro' },
  { id: 'visual-communication', name: 'Visual Communication' },
  { id: 'interaction-design', name: 'Interaction Design' },
  { id: 'information-architecture', name: 'Information Architecture' },
  { id: 'usability-testing', name: 'Usability Testing' },
  { id: 'design-systems', name: 'Design Systems' },
  { id: 'responsive-design', name: 'Responsive Design' },
  { id: 'accessibility-design', name: 'Accessibility Design' },
  { id: 'creative-problem-solving', name: 'Creative Problem-Solving' },
  { id: 'innovation', name: 'Innovation' },
  { id: 'visual-storytelling', name: 'Visual Storytelling' },
  { id: 'human-centered-design', name: 'Human-Centered Design' },

  // Professional effectiveness
  { id: 'leadership', name: 'Leadership' },
  { id: 'teamwork', name: 'Teamwork' },
  { id: 'time-management', name: 'Time Management' },
  { id: 'task-prioritization', name: 'Task Prioritization' },
  { id: 'self-management', name: 'Self-Management' },
  { id: 'professionalism', name: 'Professionalism' },
  { id: 'work-ethic', name: 'Work Ethic' },
  { id: 'accountability', name: 'Accountability' },
  { id: 'emotional-intelligence', name: 'Emotional Intelligence' },
  { id: 'resilience', name: 'Resilience' },
  { id: 'stress-management', name: 'Stress Management' },
  { id: 'flexibility', name: 'Flexibility' },
  { id: 'self-motivation', name: 'Self-Motivation' },
  { id: 'initiative', name: 'Initiative' },
  { id: 'continuous-learning', name: 'Continuous Learning' },
  { id: 'decision-making-under-pressure', name: 'Decision-Making Under Pressure' },
  { id: 'mentoring', name: 'Mentoring' },
  { id: 'delegation', name: 'Delegation' },
  { id: 'cultural-awareness', name: 'Cultural Awareness' },
  { id: 'workplace-ethics', name: 'Workplace Ethics' },
];

/** How many skills the platform offers. */
export const SKILL_COUNT = SKILL_CATALOGUE.length;

const BY_ID = new Map<string, SkillDefinition>(SKILL_CATALOGUE.map((skill) => [skill.id, skill]));

const byName = (a: SkillDefinition, b: SkillDefinition): number => a.name.localeCompare(b.name);

/** One skill by its permanent id, or undefined when the catalogue no longer has it. */
export const skillById = (id: string): SkillDefinition | undefined => BY_ID.get(id);

export const isSkillId = (id: string): boolean => BY_ID.has(id);

/**
 * The skills with these ids, in the order the pickers show them. Unknown ids
 * are dropped: a saved profile can outlive a skill that was withdrawn.
 */
export const skillsByIds = (ids: readonly string[]): SkillDefinition[] => {
  const found: SkillDefinition[] = [];
  for (const id of new Set(ids)) {
    const skill = BY_ID.get(id);
    if (skill) found.push(skill);
  }
  return found.sort(byName);
};

/**
 * The picker's search: case-insensitive match on the name, alphabetical, and
 * capped so one keystroke cannot return the whole catalogue.
 */
export const searchSkills = (query: string, limit = SKILL_COUNT): SkillDefinition[] => {
  const needle = query.trim().toLowerCase();
  const matches = needle
    ? SKILL_CATALOGUE.filter((skill) => skill.name.toLowerCase().includes(needle))
    : SKILL_CATALOGUE;
  return [...matches].sort(byName).slice(0, Math.max(0, limit));
};
