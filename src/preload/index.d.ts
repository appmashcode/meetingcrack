import type {
  AnalyzeRequest,
  AnalyzeResult,
  AnswerDelta,
  AnswerRequest,
  ApiResult,
  BackupProviderId,
  ExtrasRequest,
  ExtrasResult,
  ComposeRequest,
  SkillsRequest,
  ComposeResult,
  ExplainRequest,
  ExplainResult,
  HotkeyAction,
  ImportedFile,
  MeetingHit,
  MeetingMeta,
  MeetingRecord,
  PreparedAnswer,
  PrepareRequest,
  StoryDraft,
  StoryRequest,
  ReadyAnswerRequest,
  FieldRequest,
  PublicAccount,
  PublicState,
  Settings,
  SystemInfo,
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
  testProvider(id: BackupProviderId | 'local'): Promise<ApiResult<null>>
  installLocalStt(): Promise<void>
  installLocalLlm(): Promise<void>
  /** First-run setup: downloads listening, then answers; resolves when done, paused or failed. */
  installAllEngines(): Promise<void>
  /** Stops the downloads; Resume goes on from where they stopped. */
  pauseDownloads(): Promise<void>
  systemInfo(): Promise<SystemInfo>
  pickModelsFolder(): Promise<string | null>
  openModelsFolder(): Promise<string>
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
  /** Skills & Portfolio notes written from the role alone. */
  generateSkills(req: SkillsRequest): Promise<ApiResult<{ text: string }>>
  summary(req: SummaryRequest): Promise<ApiResult<SummaryResult>>
  /** A STAR story written from rough notes (any language). */
  writeStory(req: StoryRequest): Promise<ApiResult<StoryDraft>>
  writeReadyAnswer(req: ReadyAnswerRequest): Promise<ApiResult<string>>
  writeField(req: FieldRequest): Promise<ApiResult<string>>
  /** Likely questions with answers (up to 5 a call), or answers to the questions given. */
  prepare(req: PrepareRequest): Promise<ApiResult<Omit<PreparedAnswer, 'id'>[]>>

  /** Meeting history, kept on this computer. */
  saveMeeting(rec: MeetingRecord): Promise<ApiResult<{ id: string }>>
  listMeetings(): Promise<MeetingMeta[]>
  getMeeting(id: string): Promise<MeetingRecord | null>
  searchMeetings(query: string): Promise<MeetingHit[]>
  deleteMeeting(id: string): Promise<void>
  setMeetingCompany(id: string, company: string): Promise<MeetingMeta | null>
  clearMeetings(): Promise<void>

  copy(text: string): Promise<void>
  /** Saves meeting notes as a PDF in Downloads\Meetings; pass the earlier path to update the same file. */
  saveNotes(req: { name: string; html: string; path?: string }): Promise<ApiResult<{ path: string }>>
  /** What was copied last: a screenshot (PNG as base64) or text. */
  readClipboard(): Promise<{ kind: 'image'; png: string } | { kind: 'text'; text: string } | { kind: 'empty' }>
  /** Reads the text in a screenshot with Windows' own OCR (offline). */
  readImageText(pngBase64: string): Promise<ApiResult<{ text: string }>>
  /** A screenshot of the screen the window is on, without the window itself. */
  captureScreen(): Promise<ApiResult<{ png: string }>>
  /** Opens a saved notes file, or the Meetings folder when no path is given. */
  openNotes(path?: string): Promise<void>
  setLive(live: boolean): Promise<void>
  minimize(): Promise<void>
  toggleMaximize(): Promise<void>
  windowInfo(): Promise<{ material: boolean; maximized: boolean }>
  onMaximized(cb: (maximized: boolean) => void): () => void
  close(): Promise<void>
  /** Live preview of the meeting window's opacity (0.3-1). */
  setOpacity(v: number): Promise<void>
  /** Forget where the user moved the meeting window and put it back in its default place. */
  resetOverlayPlace(): Promise<void>
  openExternal(url: string): Promise<void>

  onHotkey(cb: (action: HotkeyAction) => void): () => void
}

declare global {
  interface Window {
    api: Api
  }
}
