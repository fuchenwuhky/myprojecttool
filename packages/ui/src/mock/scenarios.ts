/**
 * @file scenarios.ts
 * @description 7 种异常与自测场景配置驱动器，供界面快速比对与自测。
 */
import type { ScenarioId } from '../types/navigation.ts';
import type { ProjectViewModel, RecordViewModel } from '../types/models.ts';
import { MOCK_PROJECT, MOCK_RECORDS } from './dataset.ts';

export interface ScenarioData {
  readonly id: ScenarioId;
  readonly label: string;
  readonly project: ProjectViewModel;
  readonly records: ReadonlyArray<RecordViewModel>;
  readonly isOffline: boolean;
  readonly noticeType: 'unconfigured' | 'conflict' | 'saving' | 'permission_denied' | null;
}

/** 场景数据字典映射表。 */
const SCENARIO_MAP: Record<ScenarioId, ScenarioData> = {
  unconfigured: {
    id: 'unconfigured',
    label: '首次未设置',
    project: { ...MOCK_PROJECT, name: '', localPath: '', revision: 0 },
    records: [],
    isOffline: false,
    noticeType: 'unconfigured'
  },
  empty: {
    id: 'empty',
    label: '还没有工作记录',
    project: MOCK_PROJECT,
    records: [],
    isOffline: false,
    noticeType: null
  },
  offline: {
    id: 'offline',
    label: '暂时连接不上',
    project: MOCK_PROJECT,
    records: MOCK_RECORDS,
    isOffline: true,
    noticeType: null
  },
  saving: {
    id: 'saving',
    label: '正在确认保存结果',
    project: MOCK_PROJECT,
    records: MOCK_RECORDS,
    isOffline: false,
    noticeType: 'saving'
  },
  conflict: {
    id: 'conflict',
    label: '内容已被更新 (409)',
    project: MOCK_PROJECT,
    records: MOCK_RECORDS,
    isOffline: false,
    noticeType: 'conflict'
  },
  permission_denied: {
    id: 'permission_denied',
    label: '目录无权限/越界',
    project: MOCK_PROJECT,
    records: MOCK_RECORDS,
    isOffline: false,
    noticeType: 'permission_denied'
  },
  normal: {
    id: 'normal',
    label: '正常示例',
    project: MOCK_PROJECT,
    records: MOCK_RECORDS,
    isOffline: false,
    noticeType: null
  }
};

/**
 * 获取指定场景的配置与视图数据。
 * @param scenarioId 场景标识
 * @returns 对应场景下的数据状态包
 */
export function getScenarioData(scenarioId: ScenarioId): ScenarioData {
  return SCENARIO_MAP[scenarioId] ?? SCENARIO_MAP.normal;
}
