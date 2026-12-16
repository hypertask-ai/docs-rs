export { joinInterest, JoinInterest } from "./join-interest.js";

export { AppConfig } from "./app-config.js";

export { ConfigService } from "./config-service.js";

export { FileInspector } from "./file-inspector.js";

export {
  DocsSearchMatch,
  DocsSearchOutput,
  DocsSearchSection,
  ReadOutput,
  ResourceNotFound,
  SearchMatch,
  SearchOutput,
  inspectFileContract,
  readContract,
  searchContract,
  searchDocsContract,
} from "./contracts.js";

export {
  DocsMcpPageSchema,
  DocsMcpReadError,
  DocsMcpTextPartSchema,
  DocsMcpToolResultSchema,
  DocsMcpWriteError,
  deletePageContract,
  listPagesContract,
  readPageContract,
  readSidebarConfigContract,
  triggerDeployContract,
  updateSidebarConfigContract,
  writePageContract,
} from "./docs-mcp-contracts.js";

export type {
  DocsMcpPage,
  DocsMcpTextPart,
  DocsMcpToolResult,
} from "./docs-mcp-contracts.js";

export { capabilities, inspectFile } from "./inspect-file.js";

export { PromptLibrary, getPrompt, listPrompts } from "./prompts.js";

export { CafeDataError } from "./cafe-data-error.js";

export { CafeDataInvalid } from "./cafe-data-invalid.js";

export {
  cafeNewsFile,
  cafePeopleFile,
  cafeProjectsFile,
  decodeCafeData,
  decodeCafeEntries,
  describeCafeDataError,
} from "./cafe-data.js";

export {
  CafeDirectory,
  listCafeNews,
  listCafeProjects,
  listChannels,
  listPeople,
  peopleCapabilities,
  peopleFor,
  readPerson,
  searchPeople,
} from "./cafe-directory.js";

export {
  inspectMachine,
  runInspectMachine,
  type InspectOutcome,
} from "./inspect-machine.js";

export {
  FileStatsError,
  FileStatsSchema,
  formatFileStats,
  summarizeBytes,
  summarizeText,
  type FileStats,
} from "./stats.js";
