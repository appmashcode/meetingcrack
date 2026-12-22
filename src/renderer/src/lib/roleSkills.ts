/**
 * Ready-made skills for each role in the list, so choosing a role fills "Skills & Portfolio" at once.
 * They are a starting point: the user edits them, and their own text is kept per role.
 */

type Skills = { core: string[]; tools: string[] }

const S = (core: string, tools: string): Skills => ({
  core: core.split(';').map((x) => x.trim()),
  tools: tools.split(';').map((x) => x.trim())
})

const ROLE_SKILLS: Record<string, Skills> = {
  // Web
  'Full Stack Developer': S(
    'Frontend with React and TypeScript; Backend APIs with Node.js and Express; REST and GraphQL API design; SQL and NoSQL databases (PostgreSQL, MongoDB); Authentication (JWT, OAuth); Deployment and CI/CD',
    'Git, Docker, AWS or Vercel, Postman, Jest'
  ),
  'MERN Stack Developer': S(
    'MongoDB schema design and aggregation; Express.js REST APIs; React with hooks, Redux or React Query; Node.js backend and real-time features (Socket.io); Authentication with JWT and role-based access; Responsive UI with Tailwind CSS',
    'Git, Postman, Docker, Vercel or AWS, Jest'
  ),
  'MEAN Stack Developer': S(
    'MongoDB and Mongoose; Express.js REST APIs; Angular with TypeScript and RxJS; Node.js backend services; Authentication with JWT; Responsive UI with Angular Material',
    'Git, Postman, Docker, AWS, Jasmine and Karma'
  ),
  'Frontend Developer': S(
    'HTML, CSS and modern JavaScript (ES6+); TypeScript; React or Next.js; State management (Redux, Zustand, React Query); Responsive and accessible UI; Web performance optimization',
    'Git, Figma, Tailwind CSS, Vite or Webpack, Jest and Testing Library'
  ),
  'Backend Developer': S(
    'REST and GraphQL API design; Node.js, Python or Java services; SQL and NoSQL databases; Caching with Redis; Authentication and security best practices; Queues and background jobs',
    'Git, Docker, Postman, AWS, CI/CD pipelines'
  ),
  'React Developer': S(
    'React with hooks and context; TypeScript; State management (Redux Toolkit, React Query, Zustand); Component libraries and design systems; Performance tuning (memo, code splitting); Unit and integration testing',
    'Git, Vite, Tailwind CSS, Storybook, Jest and React Testing Library'
  ),
  'Next.js Developer': S(
    'Next.js App Router and Server Components; SSR, SSG and ISR; API routes and server actions; TypeScript and React; SEO and Core Web Vitals; Authentication (NextAuth)',
    'Git, Vercel, Tailwind CSS, Prisma, PostgreSQL'
  ),
  'Angular Developer': S(
    'Angular with TypeScript; RxJS and reactive forms; State management with NgRx; Component architecture and lazy loading; REST API integration; Unit testing',
    'Git, Angular CLI, Angular Material, Jasmine and Karma'
  ),
  'Vue.js Developer': S(
    'Vue 3 with Composition API; Pinia state management; Nuxt.js for SSR; TypeScript; REST API integration; Responsive UI',
    'Git, Vite, Tailwind CSS, Vitest'
  ),
  'Node.js Developer': S(
    'Node.js with Express or NestJS; REST and GraphQL APIs; MongoDB and PostgreSQL; Real-time apps with WebSockets; Authentication and API security; Microservices and message queues',
    'Git, Docker, Redis, Postman, AWS'
  ),
  'Python Developer': S(
    'Python 3 and OOP; Web APIs with FastAPI, Django or Flask; Data processing with Pandas; Automation and scripting; SQL databases and ORMs; Testing with pytest',
    'Git, Docker, PostgreSQL, Celery, AWS'
  ),
  'Django Developer': S(
    'Django and Django REST Framework; ORM and database design; Authentication and permissions; Celery background tasks; Admin customization; Testing',
    'Git, PostgreSQL, Redis, Docker, AWS'
  ),
  'Java Developer': S(
    'Core Java and OOP; Spring Boot; REST APIs and microservices; JPA and Hibernate; SQL databases; Unit testing with JUnit',
    'Git, Maven or Gradle, Docker, IntelliJ IDEA, Jenkins'
  ),
  'Spring Boot Developer': S(
    'Spring Boot, Spring MVC and Spring Security; REST APIs and microservices; Spring Data JPA and Hibernate; Messaging with Kafka or RabbitMQ; SQL databases; Testing with JUnit and Mockito',
    'Git, Maven, Docker, Kubernetes, AWS'
  ),
  '.NET Developer': S(
    'C# and .NET Core; ASP.NET Core Web API and MVC; Entity Framework Core; SQL Server; Authentication with Identity and JWT; Unit testing',
    'Git, Visual Studio, Azure, Docker'
  ),
  'PHP Developer': S(
    'PHP 8 and OOP; Laravel or CodeIgniter; MySQL database design; REST APIs; Third-party integrations (payments, email); Performance and security',
    'Git, Composer, Docker, Postman'
  ),
  'Laravel Developer': S(
    'Laravel with Eloquent ORM; REST APIs and Sanctum or Passport auth; Queues, jobs and scheduling; Blade, Livewire or Inertia; MySQL; Testing with PHPUnit',
    'Git, Composer, Redis, Docker, Forge'
  ),
  'Ruby on Rails Developer': S(
    'Ruby on Rails; Active Record and PostgreSQL; REST APIs; Background jobs with Sidekiq; Hotwire and Turbo; Testing with RSpec',
    'Git, Redis, Heroku or AWS, Docker'
  ),
  'Go Developer': S(
    'Go with goroutines and channels; REST and gRPC services; Microservices; PostgreSQL; Performance tuning; Testing',
    'Git, Docker, Kubernetes, Redis, AWS'
  ),
  'WordPress Developer': S(
    'Custom themes and child themes; Plugin development; WooCommerce stores; Elementor and Gutenberg; Speed and SEO optimization; Site security and migrations',
    'PHP, MySQL, cPanel, Git, ACF'
  ),
  'Shopify Developer': S(
    'Shopify theme development with Liquid; Custom sections and Online Store 2.0; Shopify apps and APIs; Store setup and migrations; Speed and conversion optimization; Payment and app integrations',
    'Shopify CLI, JavaScript, Git, Figma'
  ),
  // Mobile
  'Mobile App Developer': S(
    'Cross-platform apps with React Native or Flutter; Native features (camera, maps, notifications); REST API integration; Offline storage; App Store and Play Store releases; Performance optimization',
    'Git, Firebase, Xcode, Android Studio'
  ),
  'React Native Developer': S(
    'React Native with JavaScript and TypeScript; Navigation and state management (Redux, React Query); Native modules for iOS and Android; Push notifications and deep links; App Store and Play Store releases; Performance and testing',
    'Git, Expo, Firebase, Xcode, Android Studio'
  ),
  'Flutter Developer': S(
    'Flutter and Dart; State management (Provider, Riverpod, Bloc); REST API integration; Firebase (auth, Firestore, notifications); Custom animations and responsive UI; App Store and Play Store releases',
    'Git, Android Studio, Xcode, Firebase'
  ),
  'iOS Developer': S(
    'Swift and SwiftUI; UIKit; Core Data; REST API integration; Push notifications; App Store releases',
    'Xcode, Git, TestFlight, Firebase'
  ),
  'Android Developer': S(
    'Kotlin and Jetpack Compose; MVVM architecture; Room database; Retrofit and API integration; Push notifications; Play Store releases',
    'Android Studio, Git, Firebase, Gradle'
  ),
  // AI and data
  'AI Engineer': S(
    'LLM apps with OpenAI, Claude and open-source models; RAG with vector databases; Prompt engineering and evaluation; AI agents and tool calling; Python and FastAPI services; Model deployment',
    'LangChain or LlamaIndex, Pinecone or pgvector, Hugging Face, Docker'
  ),
  'Generative AI Engineer': S(
    'LLM apps and chatbots; RAG pipelines with vector databases; Prompt engineering and fine-tuning; AI agents and tool calling; Image and speech models; Evaluation and guardrails',
    'Python, LangChain, Hugging Face, OpenAI and Claude APIs, Docker'
  ),
  'Machine Learning Engineer': S(
    'Machine learning and deep learning models; Data preparation and feature engineering; Model training, tuning and evaluation; Model deployment and MLOps; Computer vision or NLP; Python',
    'PyTorch or TensorFlow, scikit-learn, MLflow, Docker, AWS SageMaker'
  ),
  'Data Scientist': S(
    'Statistical analysis and hypothesis testing; Machine learning models; Data cleaning and exploration; Data visualization and storytelling; SQL; Python',
    'Pandas, scikit-learn, Jupyter, Power BI or Tableau'
  ),
  'Data Engineer': S(
    'ETL and ELT pipelines; Data warehouses and data lakes; SQL and data modeling; Batch and streaming processing; Python; Data quality',
    'Airflow, Spark, Kafka, dbt, Snowflake or BigQuery'
  ),
  'Data Analyst': S(
    'SQL queries and reporting; Dashboards and data visualization; Excel (pivot tables, formulas); Data cleaning; KPI tracking; Business insights',
    'Power BI, Tableau, Excel, Python or Google Sheets'
  ),
  // Cloud and DevOps
  'DevOps Engineer': S(
    'CI/CD pipelines; Docker and Kubernetes; Infrastructure as Code with Terraform; Cloud on AWS, Azure or GCP; Monitoring and logging; Linux and scripting',
    'GitHub Actions or Jenkins, Terraform, Prometheus, Grafana, Bash'
  ),
  'Cloud Engineer': S(
    'AWS, Azure or GCP architecture; Networking, IAM and security; Serverless (Lambda, Cloud Functions); Infrastructure as Code; Cost optimization; Migration to the cloud',
    'Terraform, CloudFormation, Docker, Kubernetes'
  ),
  'Site Reliability Engineer': S(
    'Reliability and uptime (SLOs, SLIs); Monitoring, alerting and on-call; Incident response and postmortems; Kubernetes and cloud infrastructure; Automation; Performance and capacity planning',
    'Prometheus, Grafana, Terraform, Kubernetes, Python or Go'
  ),
  'Cybersecurity Engineer': S(
    'Security assessments and penetration testing; Network and cloud security; Vulnerability management; Incident response; Identity and access management; Compliance (ISO 27001, SOC 2)',
    'Burp Suite, Nmap, Wireshark, SIEM tools, Kali Linux'
  ),
  // Quality and design
  'QA Engineer': S(
    'Manual and exploratory testing; Test plans and test cases; Bug reporting and tracking; API testing; Regression testing; Agile and Scrum',
    'Jira, Postman, Selenium or Cypress, TestRail'
  ),
  'Test Automation Engineer': S(
    'Test automation frameworks; UI testing with Selenium, Cypress or Playwright; API testing; Tests in CI/CD pipelines; Performance testing; JavaScript, Python or Java',
    'Playwright, Cypress, Selenium, Postman, JMeter'
  ),
  'UI/UX Designer': S(
    'User research and personas; Wireframes and prototypes; UI design and design systems; Usability testing; Responsive web and mobile design; Interaction design',
    'Figma, Adobe XD, FigJam, Adobe Illustrator'
  ),
  // More
  'Software Engineer': S(
    'Data structures and algorithms; Object-oriented design; Backend and frontend development; Databases and APIs; Testing and code reviews; System design',
    'Git, Docker, CI/CD, cloud (AWS, Azure or GCP)'
  ),
  'Game Developer': S(
    'Gameplay programming; Game physics and AI; 2D and 3D game development; Performance optimization; Multiplayer basics; Publishing to mobile, PC or web',
    'Unity or Unreal Engine, C# or C++, Blender, Git'
  ),
  'Unity Developer': S(
    'Unity with C#; Gameplay systems and UI; Physics and animation; Mobile game optimization; AR and VR; Publishing to App Store and Play Store',
    'Unity, Visual Studio, Blender, Git'
  ),
  'Blockchain Developer': S(
    'Smart contracts with Solidity; Ethereum and EVM chains; Web3 frontends (ethers.js, wagmi); DeFi and NFT projects; Smart contract security and audits; Token standards (ERC-20, ERC-721)',
    'Hardhat or Foundry, MetaMask, IPFS, Node.js'
  ),
  'Embedded Systems Engineer': S(
    'Embedded C and C++; Microcontrollers (ARM, STM32, ESP32); RTOS; Communication protocols (UART, SPI, I2C, CAN); Hardware debugging; IoT devices',
    'Keil or STM32CubeIDE, oscilloscope, logic analyzer, Git'
  ),
  'Software Architect': S(
    'System design and architecture; Microservices and event-driven systems; Cloud architecture; Scalability, security and performance; Technical decisions and documentation; Mentoring teams',
    'AWS or Azure, Kubernetes, Kafka, UML and C4 diagrams'
  ),
  'Technical Lead': S(
    'Leading a development team; Architecture and code reviews; Sprint planning and estimates; Mentoring developers; Working with product and clients; Hands-on full stack development',
    'Jira, Git, CI/CD, cloud (AWS, Azure or GCP)'
  ),
  'Engineering Manager': S(
    'Building and leading engineering teams; Hiring and performance reviews; Delivery planning and roadmaps; Agile processes; Stakeholder communication; Technical strategy',
    'Jira, Confluence, Slack, Notion'
  ),
  'Product Manager': S(
    'Product strategy and roadmaps; User research and requirements; Writing user stories and PRDs; Prioritization; Working with design and engineering; Metrics and product analytics',
    'Jira, Figma, Notion, Mixpanel or Google Analytics'
  ),
  'Project Manager': S(
    'Project planning and scheduling; Scope, budget and risk management; Agile and Waterfall delivery; Client and stakeholder communication; Team coordination; Status reporting',
    'Jira, Trello or Asana, MS Project, Confluence'
  ),
  'Scrum Master': S(
    'Running Scrum ceremonies; Coaching teams on Agile; Removing blockers; Sprint metrics (velocity, burndown); Continuous improvement; Stakeholder communication',
    'Jira, Confluence, Miro'
  ),
  'Business Analyst': S(
    'Requirements gathering; Process mapping and analysis; User stories and acceptance criteria; Stakeholder workshops; Data analysis and reporting; Bridging business and tech teams',
    'Jira, Confluence, Excel, Visio or Lucidchart, SQL'
  )
}

/** Words in a custom role that point to a role above ("Mern Stack & AI Engineer" → MERN + AI). */
const KEYWORDS: [RegExp, string][] = [
  [/\bmern\b/i, 'MERN Stack Developer'],
  [/\bmean\b/i, 'MEAN Stack Developer'],
  [/react\s*native/i, 'React Native Developer'],
  [/flutter/i, 'Flutter Developer'],
  [/next\.?js/i, 'Next.js Developer'],
  [/\breact\b/i, 'React Developer'],
  [/angular/i, 'Angular Developer'],
  [/\bvue/i, 'Vue.js Developer'],
  [/node/i, 'Node.js Developer'],
  [/django/i, 'Django Developer'],
  [/python/i, 'Python Developer'],
  [/spring/i, 'Spring Boot Developer'],
  [/\bjava\b/i, 'Java Developer'],
  [/\.net|c#|asp/i, '.NET Developer'],
  [/laravel/i, 'Laravel Developer'],
  [/\bphp\b/i, 'PHP Developer'],
  [/rails|ruby/i, 'Ruby on Rails Developer'],
  [/\bgo(lang)?\b/i, 'Go Developer'],
  [/wordpress|woocommerce/i, 'WordPress Developer'],
  [/shopify/i, 'Shopify Developer'],
  [/\bios\b|swift/i, 'iOS Developer'],
  [/android|kotlin/i, 'Android Developer'],
  [/mobile|app developer/i, 'Mobile App Developer'],
  [/gen(erative)?\s*ai|llm|gpt|chatbot/i, 'Generative AI Engineer'],
  [/machine\s*learning|\bml\b|deep learning/i, 'Machine Learning Engineer'],
  [/\bai\b|artificial intelligence/i, 'AI Engineer'],
  [/data\s*scien/i, 'Data Scientist'],
  [/data\s*engineer/i, 'Data Engineer'],
  [/data|analyst|power\s*bi/i, 'Data Analyst'],
  [/devops/i, 'DevOps Engineer'],
  [/cloud|aws|azure/i, 'Cloud Engineer'],
  [/\bsre\b|reliability/i, 'Site Reliability Engineer'],
  [/secur|cyber|pentest/i, 'Cybersecurity Engineer'],
  [/automation/i, 'Test Automation Engineer'],
  [/\bqa\b|\btest|quality/i, 'QA Engineer'],
  [/\bui\b|\bux\b|design/i, 'UI/UX Designer'],
  [/full\s*stack/i, 'Full Stack Developer'],
  [/front\s*end/i, 'Frontend Developer'],
  [/back\s*end/i, 'Backend Developer'],
  [/unity/i, 'Unity Developer'],
  [/game/i, 'Game Developer'],
  [/blockchain|web3|solidity|crypto/i, 'Blockchain Developer'],
  [/embedded|iot|firmware/i, 'Embedded Systems Engineer'],
  [/architect/i, 'Software Architect'],
  [/lead/i, 'Technical Lead'],
  [/engineering manager/i, 'Engineering Manager'],
  [/product/i, 'Product Manager'],
  [/project/i, 'Project Manager'],
  [/scrum|agile/i, 'Scrum Master'],
  [/business/i, 'Business Analyst'],
  [/software|developer|engineer|programmer/i, 'Software Engineer']
]

/** The roles above a custom role points to: at most two, so the text stays focused. */
function matchRoles(role: string): string[] {
  if (ROLE_SKILLS[role]) return [role]
  const found: string[] = []
  for (const [re, name] of KEYWORDS) {
    if (found.length === 2) break
    if (re.test(role) && !found.includes(name)) {
      // "Software Engineer" is only a fallback when nothing more specific matched.
      if (name === 'Software Engineer' && found.length) continue
      found.push(name)
    }
  }
  return found
}

/** Ready-made skills for a role, or '' when the role is not about tech (then Generate with AI writes them). */
export function defaultSkills(role: string): string {
  const roles = matchRoles(role.trim())
  if (!roles.length) return ''
  const core = [...new Set(roles.flatMap((r) => ROLE_SKILLS[r].core))]
  const tools = [...new Set(roles.flatMap((r) => ROLE_SKILLS[r].tools.flatMap((t) => t.split(/,\s*/))))]
  return ['Core skills', ...core.map((x) => `- ${x}`), '', 'Tools', `- ${tools.join(', ')}`].join('\n')
}
