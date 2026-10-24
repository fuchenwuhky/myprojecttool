/**
 * @file docs.ts
 * @description 文档读取与版本的共同形状：版本状态只说明内容版本事实，不表示批准对当前磁盘仍有效。
 */

/** 文档版本状态；批准版只能另存新稿，历史版由磁盘之外的保存记录延续。 */
export type DocVersionStatus = "draft" | "approved";

/** 读取时采用的渲染方式；不可信 Markdown 降级为纯文本，不做任何隐式外联。 */
export type DocRenderMode = "markdown" | "text" | "image";

/** 文档版本摘要；sha256 为版本保存时的真实内容哈希。 */
export interface DocVersionInfo {
  readonly versionId: string;
  readonly revision: number;
  readonly status: DocVersionStatus;
  readonly sha256: string;
  readonly bytes: number;
  readonly origin: string;
  readonly approvalRef: string | null;
  readonly createdAt: string;
}

/** 一次读取的结果；versionId 为空表示该文件还没有保存版本。 */
export interface DocReadData {
  readonly path: string;
  readonly versionId: string | null;
  readonly revision: number;
  readonly status: DocVersionStatus | null;
  readonly bytes: number;
  readonly sha256: string;
  readonly content: string | null;
  readonly dataUrl: string | null;
  readonly mime: string | null;
  readonly renderMode: DocRenderMode;
  readonly renderReasons: readonly string[];
  readonly versionMatchesDisk: boolean;
  readonly editable: boolean;
  readonly editableReason: string | null;
}

/** 计划书条目的当前版本关联；matchesDisk 为假说明文件被外部改过。 */
export interface DocVersionLink {
  readonly versionId: string;
  readonly revision: number;
  readonly status: DocVersionStatus;
  readonly sha256: string;
  readonly matchesDisk: boolean;
}
