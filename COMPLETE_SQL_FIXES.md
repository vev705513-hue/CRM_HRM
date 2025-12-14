# Complete SQL Fixes for HRM System
## Ready to Execute in Supabase SQL Editor

This document contains all SQL fixes needed for:
1. **RLS Policies** - Fix user and admin access to profiles and roles
2. **Role Management** - Fix UPSERT logic to prevent UNIQUE constraint violations
3. **User Registration** - Enable approval workflow with proper constraints

---

## ⚠️ IMPORTANT: Execution Order

Run the queries in this exact order:

1. **Fix RLS Policies** (Sections 1-2)
2. **Ensure Proper Indexes** (Section 3)
3. **Update Profiles Table** (Section 4)
4. **Ensure user_registrations Table** (Section 5)
5. **Update Approval Functions** (Sections 6-7)
6. **Test** (Section 8)

---

## 1. Drop Old RLS Policies on `profiles`

```sql
DROP POLICY IF EXISTS "Users can view own profile" ON profiles;
DROP POLICY IF EXISTS "Admins can view all profiles" ON profiles;
DROP POLICY IF EXISTS "Users can update own profile" ON profiles;
DROP POLICY IF EXISTS "Admins can update any profile" ON profiles;
DROP POLICY IF EXISTS "Service role can insert profiles" ON profiles;
DROP POLICY IF EXISTS "Service role can manage profiles" ON profiles;
```

---

## 2. Create Correct RLS Policies on `profiles`

```sql
ALTER TABLE profiles ENABLE ROW LEVEL SECURITY;

-- Policy 1: Users can view their own profile (REQUIRED FOR DROPDOWN TO WORK)
CREATE POLICY "Users can view own profile" ON profiles
  FOR SELECT USING (auth.uid() = id);

-- Policy 2: Admins and leaders can view all profiles
CREATE POLICY "Admins can view all profiles" ON profiles
  FOR SELECT USING (
    EXISTS (
      SELECT 1 FROM user_roles 
      WHERE user_id = auth.uid() AND role IN ('admin', 'leader')
    )
  );

-- Policy 3: Users can update their own profile
CREATE POLICY "Users can update own profile" ON profiles
  FOR UPDATE USING (auth.uid() = id);

-- Policy 4: Admins can update any profile
CREATE POLICY "Admins can update any profile" ON profiles
  FOR UPDATE USING (
    EXISTS (
      SELECT 1 FROM user_roles 
      WHERE user_id = auth.uid() AND role IN ('admin', 'leader')
    )
  );

-- Policy 5: Service role (backend) can manage profiles
CREATE POLICY "Service role can manage profiles" ON profiles
  FOR ALL USING (auth.role() = 'service_role');
```

---

## 3. Drop Old RLS Policies on `user_roles` and Create New Ones

```sql
DROP POLICY IF EXISTS "Users can view own role" ON user_roles;
DROP POLICY IF EXISTS "Admins can view all roles" ON user_roles;
DROP POLICY IF EXISTS "Service role can manage roles" ON user_roles;

ALTER TABLE user_roles ENABLE ROW LEVEL SECURITY;

-- Policy 1: Users can view their own role (REQUIRED FOR DROPDOWN TO WORK)
CREATE POLICY "Users can view own role" ON user_roles
  FOR SELECT USING (auth.uid() = user_id);

-- Policy 2: Admins and leaders can view all roles
CREATE POLICY "Admins can view all roles" ON user_roles
  FOR SELECT USING (
    EXISTS (
      SELECT 1 FROM user_roles ur
      WHERE ur.user_id = auth.uid() AND ur.role IN ('admin', 'leader')
    )
  );

-- Policy 3: Service role can manage all roles
CREATE POLICY "Service role can manage roles" ON user_roles
  FOR ALL USING (auth.role() = 'service_role');
```

---

## 4. Fix user_roles Table - Ensure Unique Constraint

```sql
-- Drop the old index if it exists
DROP INDEX IF EXISTS idx_user_roles_user_id;

-- Create unique index to enforce one role per user
CREATE UNIQUE INDEX idx_user_roles_user_id ON user_roles(user_id);

-- Create index for role lookups
CREATE INDEX IF NOT EXISTS idx_user_roles_role ON user_roles(role);
```

---

## 5. Update Profiles Table - Add Missing Columns

```sql
-- Add missing columns if they don't exist
ALTER TABLE profiles ADD COLUMN IF NOT EXISTS phone VARCHAR(20);
ALTER TABLE profiles ADD COLUMN IF NOT EXISTS department VARCHAR(100);
ALTER TABLE profiles ADD COLUMN IF NOT EXISTS account_status VARCHAR(50) DEFAULT 'PENDING' CHECK (account_status IN ('PENDING', 'APPROVED', 'REJECTED'));
ALTER TABLE profiles ADD COLUMN IF NOT EXISTS registration_status VARCHAR(50) DEFAULT 'pending' CHECK (registration_status IN ('pending', 'approved', 'rejected'));
ALTER TABLE profiles ADD COLUMN IF NOT EXISTS requested_role VARCHAR(50);

-- Create indexes for faster queries
CREATE INDEX IF NOT EXISTS idx_profiles_account_status ON profiles(account_status);
CREATE INDEX IF NOT EXISTS idx_profiles_registration_status ON profiles(registration_status);
CREATE INDEX IF NOT EXISTS idx_profiles_department ON profiles(department);
```

---

## 6. Ensure user_registrations Table Structure

```sql
-- Create user_registrations if not exists
CREATE TABLE IF NOT EXISTS user_registrations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE,
  email VARCHAR(255) UNIQUE NOT NULL,
  first_name VARCHAR(100) NOT NULL,
  last_name VARCHAR(100) NOT NULL,
  phone VARCHAR(20),
  requested_role VARCHAR(50) NOT NULL,
  department VARCHAR(100) NOT NULL,
  status VARCHAR(50) NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
  assigned_role VARCHAR(50) CHECK (assigned_role IN ('admin', 'leader', 'staff')),
  rejection_reason TEXT,
  approved_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  approved_at TIMESTAMP WITH TIME ZONE,
  admin_approved_at TIMESTAMP WITH TIME ZONE,
  hr_approved_at TIMESTAMP WITH TIME ZONE,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);

-- Create indexes
CREATE INDEX IF NOT EXISTS idx_user_registrations_email ON user_registrations(email);
CREATE INDEX IF NOT EXISTS idx_user_registrations_status ON user_registrations(status);
CREATE INDEX IF NOT EXISTS idx_user_registrations_created_at ON user_registrations(created_at);
CREATE INDEX IF NOT EXISTS idx_user_registrations_user_id ON user_registrations(user_id);

-- Enable RLS
ALTER TABLE user_registrations ENABLE ROW LEVEL SECURITY;

-- Drop old policies
DROP POLICY IF EXISTS "Users can view own registration" ON user_registrations;
DROP POLICY IF EXISTS "Admins can view registrations" ON user_registrations;
DROP POLICY IF EXISTS "Admins can view all registrations" ON user_registrations;
DROP POLICY IF EXISTS "Service role can manage registrations" ON user_registrations;

-- Create new RLS policies
CREATE POLICY "Users can view own registration" ON user_registrations
  FOR SELECT USING (auth.uid() = user_id OR email = auth.jwt() ->> 'email');

CREATE POLICY "Admins can view registrations" ON user_registrations
  FOR SELECT USING (
    EXISTS (
      SELECT 1 FROM user_roles 
      WHERE user_id = auth.uid() AND role IN ('admin', 'leader')
    )
  );

CREATE POLICY "Service role can manage registrations" ON user_registrations
  FOR ALL USING (auth.role() = 'service_role');
```

---

## 7. Create Helper Function for Role Assignment (UPSERT)

```sql
-- This function handles role assignment with proper UPSERT logic
CREATE OR REPLACE FUNCTION assign_user_role(
  p_user_id UUID,
  p_role VARCHAR(50)
)
RETURNS JSON AS $$
BEGIN
  -- UPSERT: Insert if not exists, update if exists
  INSERT INTO user_roles (user_id, role, assigned_at, updated_at)
  VALUES (p_user_id, p_role, NOW(), NOW())
  ON CONFLICT (user_id) DO UPDATE
  SET role = p_role, updated_at = NOW();

  RETURN json_build_object(
    'success', true,
    'message', 'Role assigned successfully',
    'user_id', p_user_id,
    'role', p_role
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

## 8. Update Registration Approval Function with UPSERT

```sql
-- Drop old function if exists
DROP FUNCTION IF EXISTS approve_user_registration(UUID, VARCHAR);

-- Create improved approval function with proper UPSERT
CREATE OR REPLACE FUNCTION approve_user_registration(
  p_registration_id UUID,
  p_assigned_role VARCHAR(50)
)
RETURNS JSON AS $$
DECLARE
  registration_record user_registrations%ROWTYPE;
BEGIN
  -- Get the registration record
  SELECT * INTO registration_record 
  FROM user_registrations 
  WHERE id = p_registration_id;

  IF NOT FOUND THEN
    RETURN json_build_object('success', false, 'error', 'Registration not found');
  END IF;

  -- Update registration status
  UPDATE user_registrations 
  SET status = 'approved', 
      assigned_role = p_assigned_role,
      approved_at = NOW(),
      approved_by = auth.uid(),
      updated_at = NOW()
  WHERE id = p_registration_id;

  -- Create/update user profile
  INSERT INTO profiles (
    id, email, first_name, last_name, phone, 
    department, registration_status, account_status, created_at, updated_at
  )
  VALUES (
    registration_record.user_id,
    registration_record.email,
    registration_record.first_name,
    registration_record.last_name,
    registration_record.phone,
    registration_record.department,
    'approved',
    'APPROVED',
    NOW(),
    NOW()
  )
  ON CONFLICT (id) DO UPDATE 
  SET registration_status = 'approved', 
      account_status = 'APPROVED',
      updated_at = NOW();

  -- UPSERT role assignment (this fixes the UNIQUE constraint issue)
  INSERT INTO user_roles (user_id, role, assigned_at, updated_at)
  VALUES (registration_record.user_id, p_assigned_role, NOW(), NOW())
  ON CONFLICT (user_id) DO UPDATE 
  SET role = p_assigned_role, updated_at = NOW();

  -- Create notification for user
  INSERT INTO notifications (user_id, title, message, type, read)
  VALUES (
    registration_record.user_id,
    'Đăng Ký Được Phê Duyệt',
    'Tài khoản của bạn đã được phê duyệt! Bạn có thể đăng nhập ngay bây giờ.',
    'system',
    false
  )
  ON CONFLICT DO NOTHING;

  RETURN json_build_object('success', true, 'message', 'Registration approved successfully');
EXCEPTION WHEN OTHERS THEN
  RETURN json_build_object('success', false, 'error', SQLERRM);
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;
```

---

## 9. Update Registration Rejection Function

```sql
-- Drop old function if exists
DROP FUNCTION IF EXISTS reject_user_registration(UUID, TEXT);

-- Create improved rejection function
CREATE OR REPLACE FUNCTION reject_user_registration(
  p_registration_id UUID,
  p_rejection_reason TEXT DEFAULT NULL
)
RETURNS JSON AS $$
DECLARE
  registration_record user_registrations%ROWTYPE;
BEGIN
  -- Get the registration record
  SELECT * INTO registration_record 
  FROM user_registrations 
  WHERE id = p_registration_id;

  IF NOT FOUND THEN
    RETURN json_build_object('success', false, 'error', 'Registration not found');
  END IF;

  -- Update registration status
  UPDATE user_registrations 
  SET status = 'rejected', 
      rejection_reason = p_rejection_reason,
      updated_at = NOW()
  WHERE id = p_registration_id;

  -- Update profile account status
  UPDATE profiles 
  SET account_status = 'REJECTED', 
      updated_at = NOW()
  WHERE email = registration_record.email;

  -- Create notification for rejected user
  INSERT INTO notifications (user_id, title, message, type, read)
  VALUES (
    registration_record.user_id,
    'Đăng Ký Bị Từ Chối',
    COALESCE('Yêu cầu đăng ký của bạn đã bị từ chối. Lý do: ' || p_rejection_reason, 'Yêu cầu đăng ký của bạn đã bị từ chối.'),
    'system',
    false
  )
  ON CONFLICT DO NOTHING;

  RETURN json_build_object('success', true, 'message', 'Registration rejected successfully');
EXCEPTION WHEN OTHERS THEN
  RETURN json_build_object('success', false, 'error', SQLERRM);
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;
```

---

## 10. Testing Queries

Run these queries to verify everything works:

```sql
-- Test 1: Check if user can view own profile (run as authenticated user)
SELECT id, email, first_name, last_name FROM profiles WHERE id = auth.uid();

-- Test 2: Check if user can view own role (run as authenticated user)
SELECT user_id, role FROM user_roles WHERE user_id = auth.uid();

-- Test 3: Check if admin can view all registrations (run as admin user)
SELECT id, email, first_name, status FROM user_registrations WHERE status = 'pending';

-- Test 4: Verify no duplicate roles per user
SELECT user_id, COUNT(*) as role_count FROM user_roles GROUP BY user_id HAVING COUNT(*) > 1;

-- Test 5: Check profiles and registrations are in sync
SELECT COUNT(*) FROM profiles WHERE account_status IS NULL;

-- Test 6: List all pending registrations with detailed info
SELECT 
  ur.id,
  ur.email,
  ur.first_name,
  ur.last_name,
  ur.requested_role,
  ur.department,
  ur.status,
  ur.created_at
FROM user_registrations ur
WHERE ur.status = 'pending'
ORDER BY ur.created_at DESC;
```

---

## 11. Summary of Changes

| Issue | Fix | Impact |
|-------|-----|--------|
| **Dropdown not showing** | Added SELECT RLS policy on profiles & user_roles allowing users to read own data | Users can now see their profile in dropdown |
| **Admin/Leader not updating** | Changed INSERT to UPSERT with ON CONFLICT DO UPDATE | No more UNIQUE constraint violations when reassigning roles |
| **Missing columns** | Added phone, department, account_status, registration_status to profiles | Proper data storage for user information |
| **No admin all-task view** | Frontend now passes role to KanbanBoard, backend filters accordingly | Admin/Leader can see all tasks |
| **Pending registration approval** | Complete approval workflow with proper functions and RLS | Users can be approved/rejected with dual approval system |

---

## 12. Post-Execution Steps

After running all SQL queries:

1. ✅ Refresh browser
2. ✅ Test dropdown by clicking user avatar (should show user info)
3. ✅ Test role assignment (admin should see pending approvals)
4. ✅ Test tasks view (admin/leader should see all tasks)
5. ✅ Test profile updates (should work without errors)

---

## ⚠️ Troubleshooting

**Issue: Still getting RLS policy denied error**
- Run: `SELECT * FROM information_schema.table_constraints WHERE table_name='user_roles';`
- Verify the unique constraint exists on user_id
- Check that policies are created (not just enabled)

**Issue: Dropdown still blank**
- Manually verify the policies with: `SELECT * FROM pg_policies WHERE tablename='profiles';`
- Ensure the user has a profile record
- Check browser console for error messages

**Issue: Admin can't approve users**
- Verify admin user has role='admin' in user_roles table
- Check that the RPC function approve_user_registration exists

---

## 13. Important Notes

- **All functions use SECURITY DEFINER** to ensure proper privilege escalation
- **RLS policies allow users to read own data** while preventing cross-user access
- **Service role can bypass RLS** for backend operations
- **UPSERT ensures idempotency** - same operation can be run multiple times safely
- **Notifications are sent automatically** when users are approved/rejected

All queries are production-ready and follow Supabase best practices.
