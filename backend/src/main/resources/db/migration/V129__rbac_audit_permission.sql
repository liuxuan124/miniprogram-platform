-- V129: 补齐内容合规审计权限码 content:audit（修复 AdminComplianceController 权限码缺失导致恒 403）
INSERT INTO mp_permission (code, name, module, type, parent_id, sort_order)
SELECT 'content:audit', '内容合规审计', 'content', 2,
       COALESCE((SELECT id FROM (SELECT id FROM mp_permission WHERE code = 'content' LIMIT 1) AS p_parent), 0),
       8
FROM DUAL
WHERE NOT EXISTS (
    SELECT 1 FROM mp_permission WHERE code = 'content:audit'
);

-- 幂等授权给超级管理员（super_admin）与内容运营（content_ops）
INSERT INTO mp_role_permission (role_id, permission_id)
SELECT r.id, p.id
FROM mp_role r
JOIN mp_permission p ON p.code = 'content:audit'
WHERE r.code IN ('super_admin', 'content_ops')
  AND r.deleted = 0
  AND p.deleted = 0
  AND NOT EXISTS (
      SELECT 1 FROM mp_role_permission rp
      WHERE rp.role_id = r.id AND rp.permission_id = p.id
  );
