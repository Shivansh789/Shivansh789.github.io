// All text on the site lives here. Edit this file to change what the page says.

export const profile = {
  name: 'Shivansh Shrish Tripathi',
  title: 'AI Engineer',
  location: 'Bengaluru, India',
  tagline: 'Turning noisy CI/CD logs and raw data into answers.',
  intro:
    'I build AI agents that do real work on real data: finding the root cause of a failed build, answering questions over Elasticsearch, and calling tools through the Model Context Protocol.',
  principle: 'The model decides what to do and explains the result. Code does the counting.',
  linkedin: 'https://www.linkedin.com/in/shivansh-shrish-tripathi',
  github: 'https://github.com/Shivansh789',
};

// One entry per page section. The 3D network has one layer per section.
export const layers = [
  { id: 'top', label: 'Input', name: 'Hello' },
  { id: 'focus', label: 'Layer 1', name: 'What I do' },
  { id: 'projects', label: 'Layer 2', name: 'What I build' },
  { id: 'lab', label: 'Inference', name: 'Ask the network' },
  { id: 'connections', label: 'Attention', name: 'How it connects' },
  { id: 'playground', label: 'Training', name: 'Playground' },
  { id: 'contact', label: 'Output', name: "Let's talk" },
];

export const focus = [
  {
    id: 'agents',
    title: 'AI agents',
    text: 'Tool-calling agents that route a question, pick the right tool, and explain the result in plain language.',
  },
  {
    id: 'rag',
    title: 'Retrieval (RAG)',
    text: 'Chunking, embeddings and semantic search that ground answers in real documents and past incidents.',
  },
  {
    id: 'mcp',
    title: 'MCP servers',
    text: 'Model Context Protocol tools that give agents structured, safe access to search, tickets and analytics.',
  },
  {
    id: 'eval',
    title: 'Agent evaluation',
    text: 'Tracing and scoring agents for relevance, grounding and hallucination control, so quality is measured.',
  },
];

// `uses` gives each technology a weight from 0 to 1 for the connection map.
export const tech = ['Python', 'LLM APIs', 'Tool calling', 'Elasticsearch', 'Embeddings', 'MCP', 'Langfuse', 'Docker'];

export const projects = [
  {
    id: 'log',
    name: 'Log analyzer',
    blurb: 'Root cause from a log too big for any context window.',
    problem: 'CI logs run to millions of tokens, far beyond what one model call can read.',
    approach:
      "Counts the log's tokens, reads the model's context window, and splits the log into the fewest even chunks that fit. A small model analyses the chunks in parallel, then a stronger model reduces them to one failure report with evidence and a likely fix.",
    detail: 'Chunk size is dynamic, so the same tool handles a 128k model and a 1M model without configuration.',
    stack: ['Python', 'OpenAI-compatible APIs', 'tiktoken', 'pytest'],
    uses: { Python: 1, 'LLM APIs': 1, 'Tool calling': 0.2, Docker: 0.3 },
    repo: null,
  },
  {
    id: 'es',
    name: 'Elasticsearch chatbot',
    blurb: 'Ask CI/CD questions in plain language.',
    problem: 'Engineers wait on dashboards or ad-hoc requests to learn which stages fail and why.',
    approach:
      'A tool-calling agent routes each question to pipeline, stage or group metrics. Python computes the numbers: failure rates, bottlenecks, recovery time, linked tickets. The model only routes and formats.',
    detail: 'The data model lives in a YAML file, so it adapts to Spinnaker, Jenkins, GitLab or Argo without code changes.',
    stack: ['Python', 'Elasticsearch', 'OpenAI tool calling', 'httpx', 'Docker Compose', 'pytest'],
    uses: { Python: 1, 'LLM APIs': 0.9, 'Tool calling': 1, Elasticsearch: 1, Docker: 0.6 },
    repo: null,
  },
  {
    id: 'mcp',
    name: 'MCP servers',
    blurb: 'Structured access to data for any agent.',
    problem: 'Agents need safe, structured ways to search failures, find owners and read tickets.',
    approach:
      'FastMCP servers expose search and lookup tools over Elasticsearch, and keep session context so follow-up questions work.',
    detail: 'Agents get a typed tool interface instead of free-form access to the data.',
    stack: ['Python', 'FastMCP', 'Elasticsearch'],
    uses: { Python: 1, 'Tool calling': 0.9, Elasticsearch: 0.8, MCP: 1 },
    repo: null,
  },
  {
    id: 'rag',
    name: 'Failure intelligence (RAG)',
    blurb: 'Find the last time this broke.',
    problem: "The fix for today's failure is usually in an old bug report nobody finds.",
    approach:
      'Ingests bugs and trouble reports, turns them into structured records, embeds them into ChromaDB, and retrieves similar failures with their owning teams and past resolutions.',
    detail: 'Similarity search over embeddings finds related failures that keyword search misses.',
    stack: ['Python', 'ChromaDB', 'text-embedding-3', 'LiteLLM'],
    uses: { Python: 1, 'LLM APIs': 0.8, Embeddings: 1 },
    repo: null,
  },
  {
    id: 'quality',
    name: 'Agent quality framework',
    blurb: 'Measure agents instead of trusting them.',
    problem: 'An agent that sounds right can still pick the wrong tool or invent facts.',
    approach:
      'Traces agent runs with Langfuse and scores them with DeepEval on retrieval relevance, grounding and hallucination control. Compares RAG against MCP retrieval on a held-out set.',
    detail: 'Turns "it seems fine" into numbers you can track across versions.',
    stack: ['Python', 'Langfuse', 'DeepEval'],
    uses: { Python: 1, 'LLM APIs': 0.7, 'Tool calling': 0.6, MCP: 0.5, Embeddings: 0.5, Langfuse: 1 },
    repo: null,
  },
];

export const recognition = {
  patents: [
    { id: '381098', title: 'Selfie Mask Smart ATM Vending Machine' },
    { id: '396732', title: 'Smart Nutrient Tracking Casserole' },
  ],
  publications: [
    { venue: 'IEMIS 2022 (Springer)', title: 'AI-Based Real-Time Surveillance' },
    { venue: 'AECE 2022 (Springer)', title: 'Selfie Mask Smart ATM Vending Machine' },
  ],
  education: 'B.Tech, Electronics and Communication Engineering. Raj Kumar Goel Institute of Technology (AKTU), 2019 to 2022.',
};

// "Ask the network": each question fires a path of neurons that ends at one project.
// The seven steps line up with the seven layers of the 3D network.
export const labStages = ['Input', 'Intent', 'Route', 'Plan', 'Act', 'Combine', 'Output'];

export const lab = [
  {
    q: 'Why did my build fail?',
    project: 'log',
    steps: [
      '"Why did my build fail?"',
      'Diagnose a failure',
      'Log analysis',
      "Split the log to fit the model's context window",
      'Analyse the chunks in parallel',
      'Reduce to one failure report',
      'Root cause, evidence and a likely fix',
    ],
  },
  {
    q: 'Which stages fail the most this week?',
    project: 'es',
    steps: [
      '"Which stages fail the most this week?"',
      'Pipeline metrics',
      'Stage and pipeline tools',
      'Resolve the time window',
      'Query Elasticsearch',
      'Python computes every number',
      'A table of failure rates and top failing stages',
    ],
  },
  {
    q: 'Have we seen this failure before?',
    project: 'rag',
    steps: [
      '"Have we seen this failure before?"',
      'Find similar incidents',
      'Retrieval',
      'Embed the failure',
      'Search past bugs in ChromaDB',
      'Rank the closest matches',
      'Similar failures, owning teams and past fixes',
    ],
  },
  {
    q: 'Give my agent access to our data',
    project: 'mcp',
    steps: [
      '"Give my agent access to our data"',
      'Expose data to agents',
      'MCP server',
      'Define typed tools',
      'Search, lookup and ticket tools',
      'Keep session context across turns',
      'An agent that calls tools and gets structured results',
    ],
  },
  {
    q: 'Is my agent making things up?',
    project: 'quality',
    steps: [
      '"Is my agent making things up?"',
      'Evaluate an agent',
      'Tracing',
      'Score every run',
      'Langfuse traces, DeepEval scores',
      'Compare RAG against MCP retrieval',
      'Scores for relevance, grounding and hallucination',
    ],
  },
];
