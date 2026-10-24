/**
 * C02 成员同步：把真实角色与在岗人员写进草案 members，供成员页模板渲染。
 */

/** 把真实角色与在岗人员写进草案 members，避免“真实成员有在职、当前在岗却显示暂无”。 */
async function c02SyncDraftMembers() {
  var bridge = window.myprojecttool;
  var projectId = c02ProjectId();
  if (!bridge || projectId === null) return 0;
  var rows = c02DraftRows(projectId);
  if (rows.length === 0) return 0;
  var generation = c02Generation();
  try {
    var roles = c02ItemsOf(await bridge.projectRoles({ projectId: projectId }));
    if (c02Stale(generation)) return 0;
    var active = [];
    roles.forEach(/** 每个角色的在岗人员展开成一行。 */ function role(role) {
      (role.assignees || []).forEach(/** 生成一行在岗记录。 */ function person(person) {
        active.push({
          id: role.id, roleName: role.name, roleType: '', assignee: person.displayName,
          model: person.model, scope: role.description || '', lastHeartbeat: person.startsAt || '',
          currentNode: '', currentNodeTitle: '', status: 'online', statusText: '在岗',
          reportStatus: 'reported', reportStatusText: '已登记在岗', startDate: (person.startsAt || '').slice(0, 10)
        });
      });
    });
    rows.forEach(/** 写入每一份。 */ function write(row) { row.members = { activeRoles: active, history: [] }; });
    return active.length;
  } catch {
    return 0;
  }
}
