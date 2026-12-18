export type LogLevel = "log" | "error" | "warn" | "info";

export type LogEntry = {
  timestamp: number;
  level: LogLevel;
  message: string;
  runId?: string;
  scriptId?: string;
};
