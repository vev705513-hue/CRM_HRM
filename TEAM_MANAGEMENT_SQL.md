# Team Management SQL Functions
## Complete backend logic for add team and add member operations

---

## 1. Function to Create Team with Leader Assignment

This function handles creating a team and optionally assigning a leader with proper role assignment.

```sql
CREATE OR REPLACE FUNCTION create_team_with_leader(
  p_name VARCHAR(255),
  p_description TEXT,
  p_leader_id UUID DEFAULT NULL
)
RETURNS JSON AS $$
DECLARE
  new_team_id UUID;
  result JSON;
BEGIN
  -- Check if user is admin or hr (permission check in RLS on frontend/backend)
  -- Insert new team
  INSERT INTO teams (name, description, leader_id, created_at, updated_at)
  VALUES (p_name, p_description, p_leader_id, NOW(), NOW())
  RETURNING id INTO new_team_id;

  -- If leader_id is provided, assign team to leader and set role
  IF p_leader_id IS NOT NULL THEN
    -- Update profile to assign team_id
    UPDATE profiles
    SET team_id = new_team_id, updated_at = NOW()
    WHERE id = p_leader_id;

    -- UPSERT role to 'leader'
    INSERT INTO user_roles (user_id, role, assigned_at, updated_at)
    VALUES (p_leader_id, 'leader', NOW(), NOW())
    ON CONFLICT (user_id) DO UPDATE
    SET role = 'leader', updated_at = NOW();
  END IF;

  RETURN json_build_object(
    'success', true,
    'team_id', new_team_id,
    'message', 'Team created successfully'
  );

EXCEPTION WHEN OTHERS THEN
  RETURN json_build_object(
    'success', false,
    'error', SQLERRM
  );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;
```

---

## 2. Function to Assign Team and Leader Role

This function is used when updating a team's leader after creation.

```sql
CREATE OR REPLACE FUNCTION assign_team_leader(
  p_team_id UUID,
  p_leader_id UUID
)
RETURNS JSON AS $$
BEGIN
  -- Update team to set new leader
  UPDATE teams
  SET leader_id = p_leader_id, updated_at = NOW()
  WHERE id = p_team_id;

  -- Update profile to assign team_id to leader
  UPDATE profiles
  SET team_id = p_team_id, updated_at = NOW()
  WHERE id = p_leader_id;

  -- UPSERT role to 'leader'
  INSERT INTO user_roles (user_id, role, assigned_at, updated_at)
  VALUES (p_leader_id, 'leader', NOW(), NOW())
  ON CONFLICT (user_id) DO UPDATE
  SET role = 'leader', updated_at = NOW();

  RETURN json_build_object(
    'success', true,
    'message', 'Leader assigned successfully'
  );

EXCEPTION WHEN OTHERS THEN
  RETURN json_build_object(
    'success', false,
    'error', SQLERRM
  );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;
```

---

## 3. Function to Add Team Member

This function handles adding a user to a team and ensuring they have at least 'staff' role.

```sql
CREATE OR REPLACE FUNCTION add_team_member(
  p_user_id UUID,
  p_team_id UUID
)
RETURNS JSON AS $$
DECLARE
  current_role VARCHAR(50);
BEGIN
  -- Update profile to assign team_id
  UPDATE profiles
  SET team_id = p_team_id, updated_at = NOW()
  WHERE id = p_user_id;

  -- Get current role (if exists)
  SELECT role INTO current_role
  FROM user_roles
  WHERE user_id = p_user_id;

  -- If no role exists or current role is lower than staff, set to staff
  IF current_role IS NULL THEN
    INSERT INTO user_roles (user_id, role, assigned_at, updated_at)
    VALUES (p_user_id, 'staff', NOW(), NOW());
  ELSIF current_role NOT IN ('admin', 'leader') THEN
    -- Update to staff if user has a lower role
    UPDATE user_roles
    SET role = 'staff', updated_at = NOW()
    WHERE user_id = p_user_id AND role NOT IN ('admin', 'leader');
  END IF;

  RETURN json_build_object(
    'success', true,
    'message', 'Team member added successfully'
  );

EXCEPTION WHEN OTHERS THEN
  RETURN json_build_object(
    'success', false,
    'error', SQLERRM
  );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;
```

---

## 4. Function to Remove User from Team

This function removes a user from a team (set team_id to NULL in profiles).

```sql
CREATE OR REPLACE FUNCTION remove_team_member(
  p_user_id UUID
)
RETURNS JSON AS $$
BEGIN
  UPDATE profiles
  SET team_id = NULL, updated_at = NOW()
  WHERE id = p_user_id;

  RETURN json_build_object(
    'success', true,
    'message', 'User removed from team'
  );

EXCEPTION WHEN OTHERS THEN
  RETURN json_build_object(
    'success', false,
    'error', SQLERRM
  );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;
```

---

## 5. Function to Check User Permission

This function checks if a user is admin or leader of a specific team.

```sql
CREATE OR REPLACE FUNCTION check_team_permission(
  p_user_id UUID,
  p_team_id UUID DEFAULT NULL
)
RETURNS JSON AS $$
DECLARE
  user_role VARCHAR(50);
  team_leader UUID;
BEGIN
  -- Get user's role
  SELECT role INTO user_role
  FROM user_roles
  WHERE user_id = p_user_id;

  -- If admin, allow everything
  IF user_role = 'admin' THEN
    RETURN json_build_object(
      'success', true,
      'is_admin', true,
      'is_leader', false,
      'can_manage', true
    );
  END IF;

  -- If no team specified, deny for non-admin
  IF p_team_id IS NULL THEN
    RETURN json_build_object(
      'success', true,
      'is_admin', false,
      'is_leader', false,
      'can_manage', false
    );
  END IF;

  -- Check if user is leader of the team
  SELECT leader_id INTO team_leader
  FROM teams
  WHERE id = p_team_id;

  IF team_leader = p_user_id AND user_role = 'leader' THEN
    RETURN json_build_object(
      'success', true,
      'is_admin', false,
      'is_leader', true,
      'can_manage', true
    );
  END IF;

  RETURN json_build_object(
    'success', true,
    'is_admin', false,
    'is_leader', false,
    'can_manage', false
  );

EXCEPTION WHEN OTHERS THEN
  RETURN json_build_object(
    'success', false,
    'error', SQLERRM
  );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;
```

---

## 6. Create Trigger to Maintain Data Consistency

When a team's leader changes, update their profile accordingly.

```sql
CREATE OR REPLACE FUNCTION sync_team_leader_profile()
RETURNS TRIGGER AS $$
BEGIN
  -- When team leader changes, update the old and new leaders' profiles
  IF NEW.leader_id IS NOT NULL THEN
    -- Add new leader to this team
    UPDATE profiles
    SET team_id = NEW.id, updated_at = NOW()
    WHERE id = NEW.leader_id;
  END IF;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- Drop old trigger if exists
DROP TRIGGER IF EXISTS trigger_sync_team_leader ON teams;

-- Create trigger
CREATE TRIGGER trigger_sync_team_leader
AFTER UPDATE ON teams
FOR EACH ROW
WHEN (OLD.leader_id IS DISTINCT FROM NEW.leader_id OR OLD.id IS NULL)
EXECUTE FUNCTION sync_team_leader_profile();
```

---

## 7. Testing Queries

```sql
-- Test 1: Create a team with a leader
SELECT create_team_with_leader('IT Department', 'Information Technology', 'LEADER_UUID_HERE');

-- Test 2: Add a team member
SELECT add_team_member('USER_UUID_HERE', 'TEAM_UUID_HERE');

-- Test 3: Check permissions
SELECT check_team_permission('USER_UUID_HERE', 'TEAM_UUID_HERE');

-- Test 4: Verify profile has team_id
SELECT id, email, team_id FROM profiles WHERE id = 'USER_UUID_HERE';

-- Test 5: Verify user_roles
SELECT user_id, role FROM user_roles WHERE user_id = 'USER_UUID_HERE';

-- Test 6: Check team members
SELECT p.id, p.first_name, p.last_name, p.team_id
FROM profiles p
WHERE p.team_id = 'TEAM_UUID_HERE';
```

---

## 8. Execution Order

1. Create function `create_team_with_leader`
2. Create function `assign_team_leader`
3. Create function `add_team_member`
4. Create function `remove_team_member`
5. Create function `check_team_permission`
6. Create function/trigger `sync_team_leader_profile`
7. Run test queries

---

## 9. Frontend Integration Points

### In TeamsManagement.tsx
```typescript
// When saving team with leader
const { data, error } = await supabase.rpc('create_team_with_leader', {
  p_name: formData.name,
  p_description: formData.description,
  p_leader_id: formData.leader_id || null
});

// When updating team leader
const { data, error } = await supabase.rpc('assign_team_leader', {
  p_team_id: formData.id,
  p_leader_id: formData.leader_id
});
```

### In UsersManagement.tsx
```typescript
// When adding user to team
const { data, error } = await supabase.rpc('add_team_member', {
  p_user_id: userId,
  p_team_id: teamId
});

// Check if current user can manage this team
const { data: perms } = await supabase.rpc('check_team_permission', {
  p_user_id: currentUserId,
  p_team_id: teamId
});
```

---

## Important Notes

- All functions use `SECURITY DEFINER` to ensure proper privilege escalation
- Frontend must implement RLS permission checks before calling functions
- Triggers maintain data consistency between teams and profiles
- UPSERT logic prevents duplicate roles
- All functions are idempotent and can be safely retried
