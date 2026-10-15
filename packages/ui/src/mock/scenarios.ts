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

/**
 * 获取指定场景的配置与视图数据。
 * @param scenarioId 场景标识
 */
export function getScenarioData(scenarioId: ScenarioId): ScenarioData {
  switch (scenarioId) {
    case 'unconfigured':
      return {
        id: 'unconfigured',
        label: '首次未设置',
        project: { ...MOCK_PROJECT, name: '', localPath: '', revision: 0 },
        records: [],
        isOffline: false,
        noticeType: 'unconfigured'
      };
    case 'empty':
      return {
        id: 'empty',
        label: '还没有工作记录',
        project: MOCK_PROJECT,
        records: [],
        isOffline: false,
        noticeType: null
      };
    case 'offline':
      return {
        id: 'offline',
        label: '暂时连接不上',
        project: MOCK_PROJECT,
        records: MOCK_RECORDS,
        isOffline: true,
        noticeType: null
      };
    case 'saving':
      return {
        id: 'saving',
        label: '正在确认保存结果',
        project: MOCK_PROJECT,
        records: MOCK_RECORDS,
        isOffline: false,
        noticeType: 'saving'
      };
    case 'conflict':
      return {
        id: 'conflict',
        label: '内容已被更新 (409)',
        project: MOCK_PROJECT,
        records: MOCK_RECORDS,
        isOffline: false,
        noticeType: 'conflict'
      };
    case 'permission_denied':
      return {
        id: 'permission_denied',
        label: '目录无权限/越界',
        project: MOCK_PROJECT,
        records: MOCK_RECORDS,
        isOffline: false,
        noticeType: 'permission_denied'
      };
    case 'normal':
    default:
      return {
        id: 'normal',
        label: '正常示例',
        project: MOCK_PROJECT,
        records: MOCK_RECORDS,
        isOffline: false,
        noticeType: null
      };
  }
}
