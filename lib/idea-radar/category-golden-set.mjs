export const GOLDEN_CATEGORY_SET = [
  // Leadership
  { title: "Leading Through Uncertainty", description: "An executive helps a team make strategic decisions when information is incomplete.", expected: "Leadership" },
  { title: "Why Leaders Ask Better Questions", description: "Strong leaders use questions to create ownership and improve decision quality.", expected: "Leadership" },
  { title: "A CEO Changes the Company's Strategic Direction", description: "The chief executive sets a new long-term vision and aligns the organization around it.", expected: "Leadership" },
  { title: "Influence Without Authority", description: "A leader earns trust and gets people aligned even without formal control.", expected: "Leadership" },
  { title: "When Leaders Solve Every Problem", description: "Leaders can weaken teams when they become the default answer to every issue.", expected: "Leadership" },

  // Entrepreneurship
  { title: "Founder Raises Seed Funding for a New Startup", description: "A startup founder raises capital to launch and scale a new business.", expected: "Entrepreneurship" },
  { title: "Why Small Experiments Beat Startup Assumptions", description: "Entrepreneurs test ideas cheaply before committing major resources.", expected: "Entrepreneurship" },
  { title: "Finding Product-Market Fit", description: "A startup changes its business model after learning what customers actually value.", expected: "Entrepreneurship" },
  { title: "The Founder Problem of Falling in Love With an Idea", description: "Founders can become attached to a solution before validating the customer problem.", expected: "Entrepreneurship" },
  { title: "How Bootstrapped Companies Scale", description: "A founder explains how a young company grew revenue without venture capital.", expected: "Entrepreneurship" },

  // Career
  { title: "The Skills Employers Want in 2027", description: "Hiring managers identify capabilities that will improve candidates' employability.", expected: "Career" },
  { title: "How to Prepare for a Job Interview", description: "Practical advice for candidates preparing for interviews and evaluating opportunities.", expected: "Career" },
  { title: "Career Change at 40", description: "A professional moves into a new field and rebuilds their career capital.", expected: "Career" },
  { title: "Why Your Job Title Is Not Your Career", description: "Professional growth comes from skills, relationships, judgment, and experience.", expected: "Career" },
  { title: "AI Is Reshaping Entry-Level Jobs", description: "Automation is changing which roles and skills are available to early-career workers.", expected: "Career" },

  // Psychology
  { title: "Why First Impressions Are Hard to Change", description: "People interpret new information through mental models formed from early impressions.", expected: "Psychology" },
  { title: "How Cognitive Bias Changes Decisions", description: "Researchers examine how mental shortcuts influence human judgment.", expected: "Psychology" },
  { title: "Why People Resist Change", description: "Emotional responses to uncertainty and loss can make rational change difficult.", expected: "Psychology" },
  { title: "What Happens Inside the Brain During Memory Formation", description: "Researchers investigate the cognitive and neural mechanisms behind memory.", expected: "Psychology" },
  { title: "Why Stories Are Easier to Remember", description: "Context and meaning influence how people encode and retrieve information.", expected: "Psychology" },

  // Productivity
  { title: "The Hidden Cost of Context Switching", description: "Moving between unrelated tasks creates cognitive friction and reduces focused work.", expected: "Productivity" },
  { title: "How Deep Work Improves Output", description: "Protecting uninterrupted blocks of attention helps people complete important work.", expected: "Productivity" },
  { title: "Why Reducing Tasks Can Improve Productivity", description: "Removing low-value work creates more capacity for important priorities.", expected: "Productivity" },
  { title: "A Better System for Managing Your Time", description: "A practical workflow helps people prioritize tasks and protect focused time.", expected: "Productivity" },
  { title: "Why Starting a Task Is Often the Hardest Part", description: "Reducing the first step can lower the friction of beginning important work.", expected: "Productivity" },

  // Personal Growth
  { title: "Why Discomfort Can Be a Sign of Learning", description: "Unfamiliar situations can expand capability and self-awareness.", expected: "Personal Growth" },
  { title: "The Difference Between Confidence and Certainty", description: "Healthy confidence leaves room for uncertainty, learning, and changing your mind.", expected: "Personal Growth" },
  { title: "How to Build Resilience After Failure", description: "Personal resilience develops through reflection and adapting after setbacks.", expected: "Personal Growth" },
  { title: "Why Comparison Can Hide Your Progress", description: "Comparing yourself with others can obscure gradual improvements in your own capabilities.", expected: "Personal Growth" },
  { title: "Changing a Belief After Learning Something New", description: "Personal development sometimes means updating your beliefs when evidence changes.", expected: "Personal Growth" },

  // Motivation
  { title: "Why Motivation Often Follows Action", description: "Taking a small action can create momentum instead of waiting to feel motivated.", expected: "Motivation" },
  { title: "How to Keep Going After Failure", description: "An inspirational story about persistence and determination after a major setback.", expected: "Motivation" },
  { title: "The Story of an Athlete Who Refused to Quit", description: "A compelling story about determination overcoming repeated setbacks.", expected: "Motivation" },
  { title: "Why Progress Can Create Motivation", description: "Visible progress can reinforce the desire to continue taking action.", expected: "Motivation" },
  { title: "Turning Setbacks Into Forward Motion", description: "An inspirational account of using failure as fuel for another attempt.", expected: "Motivation" },

  // Marketing
  { title: "How a Brand Repositioned Itself", description: "A company changed its market positioning and messaging to reach a new audience.", expected: "Marketing" },
  { title: "What Makes an Advertising Campaign Memorable", description: "A campaign analysis explores creative strategy, audience response, and brand recall.", expected: "Marketing" },
  { title: "Customer Acquisition Through Content", description: "A company uses content marketing to attract and convert prospective customers.", expected: "Marketing" },
  { title: "Why People Buy From Brands They Remember", description: "Brand awareness and positioning influence customer choice.", expected: "Marketing" },
  { title: "The Persuasion Lessons of a Great Copywriter", description: "An advertising expert explains how messaging can persuade customers.", expected: "Marketing" },

  // Management
  { title: "Why Delegation Is More Than Assigning Tasks", description: "Managers transfer context, authority, and responsibility so others can own outcomes.", expected: "Management" },
  { title: "Why Meetings Multiply When Decisions Are Unclear", description: "Teams schedule unnecessary meetings when ownership and decision rights are ambiguous.", expected: "Management" },
  { title: "How to Improve Team Performance", description: "A manager changes processes, expectations, and feedback systems to improve execution.", expected: "Management" },
  { title: "Building Better Operating Processes", description: "An organization standardizes workflows to improve service quality and operational efficiency.", expected: "Management" },
  { title: "Giving Useful Feedback to Employees", description: "A manager focuses feedback on observable behavior and specific improvement.", expected: "Management" },

  // Innovation
  { title: "A New AI System Solves a Difficult Scientific Problem", description: "Researchers introduce a novel AI method that enables a previously difficult scientific breakthrough.", expected: "Innovation" },
  { title: "Breakthrough Battery Technology", description: "Scientists develop a new battery chemistry that could substantially improve energy storage.", expected: "Innovation" },
  { title: "A New Method for Treating Disease", description: "Researchers develop an experimental treatment using a novel biological mechanism.", expected: "Innovation" },
  { title: "AI Agents Transform Software Engineering", description: "A new generation of autonomous agents changes how software is designed and built.", expected: "Innovation" },
  { title: "Quantum-Resistant Cryptography Breakthrough", description: "Researchers develop a new cryptographic approach designed to withstand future quantum attacks.", expected: "Innovation" },

  // Interesting Stories
  { title: "The Strange History of an Abandoned Railway Station", description: "A fascinating historical story about an unusual place and the people connected to it.", expected: "Interesting Stories" },
  { title: "A Curious Discovery in an Old Family Archive", description: "Researchers uncover a surprising personal story in decades-old documents.", expected: "Interesting Stories" },
  { title: "The Unexpected Chain Reaction Behind a Local Event", description: "A compelling account of an unusual event with no strong business, career, productivity, or psychological focus.", expected: "Interesting Stories" },
  { title: "A Remarkable Story From Everyday Life", description: "An unusual human-interest story that is compelling but does not fit another editorial category.", expected: "Interesting Stories" },
  { title: "The Mystery of a Forgotten Invention", description: "A historical curiosity about an inventor and an overlooked invention.", expected: "Interesting Stories" },

  // Boundary cases: primary category should reflect dominant editorial intent.
  { title: "A Startup Builds a Breakthrough AI Product", description: "The main story is about a founder validating a business, raising funding, and finding product-market fit using a novel AI product.", expected: "Entrepreneurship", secondaryExpected: ["Innovation"] },
  { title: "A New AI Breakthrough Changes an Industry", description: "The main story is the technical breakthrough and what the new technology makes possible, not the company behind it.", expected: "Innovation", secondaryExpected: ["Entrepreneurship"] },
  { title: "A CEO Introduces a New Operating Model", description: "The CEO sets a strategic direction and changes how the organization will compete.", expected: "Leadership", secondaryExpected: ["Management"] },
  { title: "A Manager Redesigns Team Workflows", description: "The main focus is process design, ownership, execution, and team performance.", expected: "Management", secondaryExpected: ["Productivity"] },
  { title: "Why Fear Changes How People Respond to Change", description: "The story explains the psychological mechanisms behind resistance and uncertainty.", expected: "Psychology", secondaryExpected: ["Personal Growth"] },
  { title: "A Scientist Discovers a New Treatment", description: "The story centers on a novel scientific discovery and potential treatment innovation.", expected: "Innovation", secondaryExpected: ["Psychology"] },
  { title: "An Inspirational Founder Overcomes Repeated Failure", description: "The dominant editorial angle is the founder's determination and inspirational journey rather than the business mechanics.", expected: "Motivation", secondaryExpected: ["Entrepreneurship"] },
  { title: "A Marketing Campaign Becomes a Cultural Phenomenon", description: "The story is primarily about the campaign, positioning, messaging, and audience response.", expected: "Marketing", secondaryExpected: ["Interesting Stories"] },
];
