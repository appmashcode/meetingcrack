import type {
  AnalyzeRequest,
  AnalyzeResult,
  AnswerDelta,
  AnswerRequest,
  ApiResult,
  BackupProviderId,
  LocalSttStatus,
  ExtrasRequest,
  ExtrasResult,
  ComposeRequest,
  ComposeResult,
  ExplainRequest,
  ExplainResult,
  HotkeyAction,
  ImportedFile,
  PublicAccount,
  PublicState,
  Settings,
  SummaryRequest,
  SummaryResult,
  TranscribeRequest,
  TranscribeResult
} from '../shared/types'

export interface Api {
  getState(): Promise<PublicState>
  saveSettings(s: Settings): Promise<PublicState>
  addAccount(label: string, key: string): Promise<PublicState>
  removeAccount(id: string): Promise<PublicState>
  activateAccount(id: string): Promise<PublicState>
  refreshUsage(): Promise<{ state: PublicState; error: string | null }>
  onUsageChanged(cb: (accounts: PublicAccount[]) => void): () => void
  onAccountsChanged(cb: (d: { state: PublicState; message: string }) => void): () => void
  testApiKey(key?: string): Promise<ApiResult<null>>
  /** Saves (or with an empty key removes) a backup provider. */
  setProvider(id: BackupProviderId, key: string, accountId?: string): Promise<PublicState>
  testProvider(id: BackupProviderId): Promise<ApiResult<null>>
  installLocalStt(): Promise<void>
  onLocalSttStatus(cb: (s: LocalSttStatus) => void): () => void
  importFile(): Promise<ApiResult<ImportedFile | null>>

  transcribe(req: TranscribeRequest): Promise<ApiResult<TranscribeResult>>
  analyze(req: AnalyzeRequest): Promise<ApiResult<AnalyzeResult>>
  answer(req: AnswerRequest): Promise<ApiResult<{ answer: string }>>
  cancelAnswer(streamId: string): Promise<void>
  answerExtras(req: ExtrasRequest): Promise<ApiResult<ExtrasResult>>
  onAnswerDelta(cb: (d: AnswerDelta) => void): () => void
  warmup(): Promise<void>
  explain(req: ExplainRequest): Promise<ApiResult<ExplainResult>>
  compose(req: ComposeRequest): Promise<ApiResult<ComposeResult>>
  summary(req: SummaryRequest): Promise<ApiResult<SummaryResult>>

  copy(text: string): Promise<void>
  setLive(live: boolean): Promise<void>
  minimize(): Promise<void>
  toggleMaximize(): Promise<void>
  windowInfo(): Promise<{ material: boolean; maximized: boolean }>
  onMaximized(cb: (maximized: boolean) => void): () => void
  close(): Promise<void>
  openExternal(url: string): Promise<void>

  onHotkey(cb: (action: HotkeyAction) => void): () => void
}

declare global {
  interface Window {
    api: Api
  }
}
