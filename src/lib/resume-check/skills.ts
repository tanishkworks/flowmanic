/** Skills we look for, most used spelling first. Other spellings follow after a bar. */
const LIST = `Java|Core Java|Advanced Java;JavaScript|JS|Java Script;TypeScript;Python;C++|CPP;C#|C Sharp;C Programming|C Language;Golang|Go Lang;Rust;PHP;Ruby;Ruby on Rails;Kotlin;Swift;Scala;Dart;Perl;Shell Scripting|Bash|Shell;PowerShell;R Programming|R Studio|RStudio
SQL;MySQL|My SQL;PostgreSQL|Postgres;MongoDB|Mongo DB;Oracle;SQL Server|MSSQL|MS SQL;Redis;Cassandra;DynamoDB;Firebase;Supabase;SQLite;PL/SQL;NoSQL;Elasticsearch|Elastic Search;Kafka;RabbitMQ
HTML|HTML5;CSS|CSS3;Tailwind CSS|Tailwind;Bootstrap;Sass|SCSS;jQuery;React|ReactJS|React.js;Redux;Angular|AngularJS;Vue|Vue.js|VueJS;Next.js|NextJS;Node.js|NodeJS|Node;Express|Express.js|ExpressJS;Spring Boot|SpringBoot;Spring;Hibernate;JPA;Servlets|JSP;Django;Flask;FastAPI;Laravel;CodeIgniter;WordPress;Shopify;.NET|ASP.NET|.NET Core|Dot Net;MERN;MEAN;Responsive Design|Responsive Web Design
REST API|REST APIs|RESTful|RESTful APIs|RESTful API|REST;GraphQL;SOAP;JSON;XML;WebSockets|WebSocket;Microservices|Microservice;API Integration;JWT;OAuth
Data Structures|DSA|Data Structures and Algorithms;Algorithms;OOP|OOPs|Object Oriented Programming|Object-Oriented Programming;DBMS|Database Management;Operating Systems;Computer Networks;System Design;Design Patterns;Problem Solving|Problem-Solving;Debugging;Unit Testing;JUnit
Git;GitHub;GitLab;Docker;Kubernetes;Jenkins;CI/CD;Terraform;Ansible;AWS|Amazon Web Services;EC2;Azure;GCP|Google Cloud|Google Cloud Platform;Linux|Ubuntu;Nginx;Prometheus;Grafana;Maven
Android|Android Studio;iOS;Flutter;React Native;Jetpack Compose
Selenium;Manual Testing;Automation Testing|Test Automation;API Testing;Regression Testing;Functional Testing;Performance Testing;Test Cases|Test Case;Postman;JMeter;Cypress;Playwright;TestNG;Cucumber;Appium;Bug Tracking|Defect Tracking;JIRA;Confluence;SDLC;STLC;Agile;Scrum
Machine Learning|ML;Deep Learning;NLP|Natural Language Processing;Computer Vision;OpenCV;Generative AI|GenAI|Gen AI;LLMs|LLM|Large Language Models;LangChain;RAG;Prompt Engineering;Pandas;NumPy;Scikit-learn|Sklearn;TensorFlow;PyTorch;Keras;Matplotlib;Seaborn;Statistics|Statistical Analysis;Data Science;Data Analysis|Data Analytics|Data Analyst;Data Visualization|Data Visualisation;Data Cleaning;Data Modeling|Data Modelling;Data Mining;EDA|Exploratory Data Analysis;ETL;Data Warehousing|Data Warehouse;Spark|PySpark|Apache Spark;Hadoop;Airflow;Snowflake;Databricks;dbt;BigQuery;A/B Testing;Forecasting;Dashboards|Dashboard|Dashboarding
Power BI|PowerBI;DAX;Power Query;Tableau;Looker|Looker Studio;Excel|MS Excel|Microsoft Excel|Advanced Excel|MS-Excel;Pivot Tables|Pivot Table;VLOOKUP;XLOOKUP;Macros|VBA;MIS|MIS Reporting|MIS Reports;Google Sheets;PowerPoint|MS PowerPoint|Microsoft PowerPoint;MS Word|Microsoft Word;MS Office|Microsoft Office|MS-Office;Google Workspace|G Suite;Data Entry;Typing;Documentation
Tally|Tally ERP|Tally Prime|TallyPrime|Tally ERP 9;GST|GST Returns|GST Filing;TDS;Income Tax;Direct Tax;Indirect Tax;Taxation;Accounting;Bookkeeping|Book Keeping;Accounts Payable;Accounts Receivable;General Ledger;Journal Entries;Bank Reconciliation|BRS;Reconciliation;Invoicing|Invoice Processing;Auditing|Audit|Internal Audit|Statutory Audit;Costing;Budgeting;Balance Sheet;Financial Statements|Financial Reporting;Ind AS;IFRS;US GAAP|GAAP;Financial Modelling|Financial Modeling;Financial Analysis;Valuation;Ratio Analysis;Equity Research;Investment Banking;Mutual Funds;KYC;AML;Credit Analysis;Risk Management;QuickBooks;Zoho Books;SAP;SAP FICO;Bloomberg
CRM;Salesforce;HubSpot;Zoho CRM|Zoho;Freshdesk;Zendesk;Sales;Inside Sales;Field Sales;B2B Sales|B2B;B2C Sales|B2C;SaaS;Business Development;Lead Generation;Lead Qualification;Cold Calling|Cold Calls;Cold Emailing|Cold Email;Negotiation;Upselling|Cross-selling|Cross Selling;Client Relationship|Client Relationship Management|Client Management|Relationship Management;Account Management;Market Research;Customer Support|Customer Service|Customer Care;Customer Success;Voice Process;Non-Voice|Non Voice;Email Support;Chat Support;Ticketing;Troubleshooting;Technical Support;Telecalling|Tele Calling
Communication Skills|Communication|Verbal Communication|Written Communication;English;Hindi;Presentation Skills|Presentations|Presentation;Stakeholder Management;Time Management;Teamwork|Team Work|Team Player;Leadership;Project Management;Team Management;Event Management;Coordination;Interpersonal Skills;Analytical Skills|Analytical Thinking
SEO|Search Engine Optimization|Search Engine Optimisation;SEM;On-Page SEO|On Page SEO;Off-Page SEO|Off Page SEO;Keyword Research;Link Building;Google Ads|AdWords|Google AdWords;PPC;Meta Ads|Facebook Ads|Instagram Ads;Google Analytics|GA4;Google Search Console|Search Console;Google Tag Manager;Digital Marketing;Performance Marketing;Social Media Marketing|Social Media|SMM|Social Media Management;Content Marketing;Content Writing;Content Creation;Copywriting|Copy Writing;Blogging;Email Marketing;Mailchimp;Influencer Marketing;Brand Management|Branding;Affiliate Marketing;SEMrush;Ahrefs;Marketing Automation;Community Management;Ad Campaigns|Campaign Management
Canva;Photoshop|Adobe Photoshop;Illustrator|Adobe Illustrator;InDesign;CorelDRAW|Corel Draw;Figma;Adobe XD;Sketch;UI/UX|UX Design|UI Design|UI/UX Design;Wireframing|Wireframes;Prototyping;User Research;Usability Testing;Graphic Design;Typography;Video Editing;Premiere Pro|Adobe Premiere Pro;After Effects;DaVinci Resolve;CapCut;Blender;Motion Graphics
Recruitment|Talent Acquisition|Recruiting;Sourcing;Screening|Resume Screening;Naukri|Naukri Portal;Onboarding|Employee Onboarding;Payroll|Payroll Processing;Employee Engagement;Employee Relations;Labour Laws|Labor Laws|Labour Law;HRMS|HRIS;Attendance Management;Training and Development;Performance Management;HR Operations
Operations|Operations Management;Supply Chain|Supply Chain Management;Logistics;Inventory Management|Inventory;Procurement|Purchasing;Vendor Management;Warehouse Management|Warehousing;Quality Control;Quality Assurance|QA;Six Sigma;Lean Manufacturing|Lean;Kaizen;5S;Process Improvement;Root Cause Analysis|RCA;SOP|SOPs;Production Planning;Order Processing;ERP;Import Export|EXIM
AutoCAD|Auto CAD;SolidWorks|Solid Works;CATIA;Creo;Fusion 360;Revit;STAAD Pro|STAAD.Pro;ETABS;Primavera;MS Project|Microsoft Project;ANSYS;MATLAB;Simulink;CNC;GD&T;HVAC;BIM;Quantity Surveying|Quantity Estimation;Site Supervision;Surveying;PLC;SCADA;Electrical Wiring|Wiring;Power Systems;Embedded Systems|Embedded C;Arduino;Raspberry Pi;Microcontrollers|Microcontroller;PCB Design|PCB;VLSI;Verilog;VHDL;FPGA;IoT|Internet of Things;Robotics
Networking;CCNA;TCP/IP;Active Directory;Windows Server;Hardware Troubleshooting;VMware;Cybersecurity|Cyber Security;Information Security;Penetration Testing|VAPT;SIEM|Splunk;Ethical Hacking;Wireshark;Kali Linux;ITIL;ServiceNow
Lesson Planning;Classroom Management;Curriculum Development|Curriculum;Patient Care;Pharmacovigilance;Clinical Research;Medical Coding;GMP;GLP;HPLC;Legal Research;Contract Drafting|Drafting;Food Safety|HACCP|FSSAI`;

export const SKILLS = LIST.split(/[;\n]/).map((s) => s.split('|'));

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '[\\s\\-]+');
/** Short capital names that are also plain words or initials when written small */
const EXACT = new Set(['ML', 'RAG', 'REST', 'Spring', 'Go Lang', 'Shell', 'Dart', 'Swift', 'Rust', 'Express', 'Node', 'Oracle', 'Sketch', 'Spark', 'Bash', 'Looker', 'Lean', 'EDA', 'Creo', 'Scala', 'Looker', 'Blender', 'Flask', 'Kafka', 'Snowflake', 'Canva', 'MEAN', 'SEM', 'SOAP', 'PCB', 'MIS', 'ERP', 'JS', 'Audit', 'Redis']);
const RES = new Map<string, RegExp>();
/** Spellings are tried longest first, so "Communication Skills" is not counted again as "Communication". No look-behind: iPhones before iOS 16.4 cannot run it. */
function re(names: string[], exact: boolean): RegExp | null {
  const key = `${names[0]}|${exact}`;
  let r = RES.get(key);
  if (!r) {
    const own = names.filter((n) => EXACT.has(n) === exact).sort((a, b) => b.length - a.length);
    if (!own.length) return null;
    RES.set(key, (r = new RegExp(`(?:^|[^\\p{L}\\p{N}+#.@/])(?:${own.map(esc).join('|')})(?![\\p{L}\\p{N}+#]|\\.\\p{L}|@)`, exact ? 'gu' : 'giu')));
  }
  r.lastIndex = 0;
  return r;
}

/** How often any spelling of the skill appears. */
export const countSkill = (text: string, names: string[]) => [true, false].reduce((n, exact) => n + (text.match(re(names, exact) ?? /$^/g)?.length ?? 0), 0);
export const hasSkill = (text: string, names: string[]) => [true, false].some((exact) => re(names, exact)?.test(text));

/** A longer name already covers the shorter one inside it, so the shorter one is not listed twice. */
const COVERS: [string, string][] = [['Spring Boot', 'Spring'], ['SAP FICO', 'SAP'], ['On-Page SEO', 'SEO'], ['Zoho Books', 'Zoho CRM'], ['Inside Sales', 'Sales'], ['Field Sales', 'Sales'], ['B2B Sales', 'Sales'], ['HR Operations', 'Operations'], ['Bank Reconciliation', 'Reconciliation']];

export function skillsIn(text: string): string[][] {
  const named = SKILLS.filter((s) => hasSkill(text, s));
  return named.filter((s) => !COVERS.some(([long, short]) => s[0] === short && named.some((n) => n[0] === long) && countSkill(text, s) <= countSkill(text, named.find((n) => n[0] === long)!)));
}
