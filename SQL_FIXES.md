# SQL Fixes: RLS Policies, Role Management, and User Registration

This file contains all necessary SQL fixes for:
1. **RLS Policy Issues** - Allow users to read their own profiles and roles
2. **Role Assignment UPSERT** - Fix UNIQUE constraint violations in user_roles
3. **User Registration Approval** - Enable proper approval workflow

---

## 1. Fix RLS Policies on `profiles` Table

```sql
-- Drop existing policies if they exist
DROP POLICY IF EXISTS "Users can view own profile" ON profiles;
DROP POLICY IF EXISTS "Admins can view all profiles" ON profiles;
DROP POLICY IF EXISTS "Users can update own profile" ON profiles;
DROP POLICY IF EXISTS "Admins can update any profile" ON profiles;
DROP POLICY IF EXISTS "Service role can insert profiles" ON profiles;

-- Enable RLS (if not already enabled)
ALTER TABLE profiles ENABLE ROW LEVEL SECURITY;

-- Policy 1: Users can view their own profile
CREATE POLICY "Users can view own profile" ON profiles
  FOR SELECT USING (auth.uid() = id);

-- Policy 2: Admins can view all profiles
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

-- Policy 5: Service role can insert and manage profiles
CREATE POLICY "Service role can manage profiles" ON profiles
  FOR ALL USING (auth.role() = 'service_role');
```

---

## 2. Fix RLS Policies on `user_roles` Table

```sql
-- Drop existing policies if they exist
DROP POLICY IF EXISTS "Users can view own role" ON user_roles;
DROP POLICY IF EXISTS "Admins can view all roles" ON user_roles;
DROP POLICY IF EXISTS "Service role can manage roles" ON user_roles;

-- Enable RLS (if not already enabled)
ALTER TABLE user_roles ENABLE ROW LEVEL SECURITY;

-- Policy 1: Users can view their own role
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

## 3. Fix User Role Assignment - UPSERT Logic

The current issue: INSERT fails with UNIQUE constraint violation when updating an existing role.

**Solution**: Use proper UPSERT (ON CONFLICT DO UPDATE) in the function:

```sql
-- Create improved function for assigning roles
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

## 4. Updated Registration Approval Function with UPSERT

```sql
-- Create improved approval function
CREATE OR REPLACE FUNCTION approve_user_registration(
  registration_id UUID,
  assigned_role VARCHAR(50)
)
RETURNS JSON AS $$
DECLARE
  registration_record user_registrations%ROWTYPE;
  result JSON;
BEGIN
  -- Get the registration record
  SELECT * INTO registration_record 
  FROM user_registrations 
  WHERE id = registration_id;

  IF NOT FOUND THEN
    RETURN json_build_object('success', false, 'error', 'Registration not found');
  END IF;

  -- Update registration status
  UPDATE user_registrations 
  SET status = 'approved', 
      assigned_role = assigned_role,
      approved_at = NOW(),
      approved_by = auth.uid(),
      updated_at = NOW()
  WHERE id = registration_id;

  -- Create/update user profile
  INSERT INTO profiles (
    id, email, first_name, last_name, phone, 
    department, registration_status, created_at, updated_at
  )
  VALUES (
    registration_record.user_id,
    registration_record.email,
    registration_record.first_name,
    registration_record.last_name,
    registration_record.phone,
    registration_record.department,
    'approved',
    NOW(),
    NOW()
  )
  ON CONFLICT (id) DO UPDATE 
  SET registration_status = 'approved', updated_at = NOW();

  -- UPSERT role (use proper conflict handling)
  INSERT INTO user_roles (user_id, role, assigned_at, updated_at)
  VALUES (registration_record.user_id, assigned_role, NOW(), NOW())
  ON CONFLICT (user_id) DO UPDATE 
  SET role = assigned_role, updated_at = NOW();

  -- Create notification for user
  INSERT INTO notifications (user_id, title, message, type, read)
  VALUES (
    registration_record.user_id,
    'Đăng Ký Được Phê Duyệt',
    'Tài khoản của bạn đã được phê duyệt! Bạn có thể đăng nhập ngay bây giờ.',
    'system',
    false
  );

  RETURN json_build_object('success', true, 'message', 'Registration approved successfully');
EXCEPTION WHEN OTHERS THEN
  RETURN json_build_object('success', false, 'error', SQLERRM);
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;
```

---

## 5. Ensure Proper Indexes for user_roles

```sql
-- Drop old index if it exists (to recreate unique constraint properly)
DROP INDEX IF EXISTS idx_user_roles_user_id;

-- Create unique index on user_id to enforce one role per user
CREATE UNIQUE INDEX idx_user_roles_user_id ON user_roles(user_id);

-- Create additional index for role lookups
CREATE INDEX idx_user_roles_role ON user_roles(role);
```

---

## 6. Check Profile Structure and Add Missing Columns

```sql
-- Add missing columns to profiles if they don't exist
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

## 7. Ensure user_registrations Table Structure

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

-- RLS Policies for user_registrations
DROP POLICY IF EXISTS "Users can view own registration" ON user_registrations;
DROP POLICY IF EXISTS "Admins can view registrations" ON user_registrations;
DROP POLICY IF EXISTS "Service role can manage registrations" ON user_registrations;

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

## 8. Testing Queries

```sql
-- Test 1: Check if a user can view their own profile
-- Run as: authenticated user
SELECT id, email, first_name, last_name FROM profiles WHERE id = auth.uid();

-- Test 2: Check if a user can view their own role
-- Run as: authenticated user
SELECT user_id, role FROM user_roles WHERE user_id = auth.uid();

-- Test 3: Check if admin can view all registrations
-- Run as: admin user
SELECT id, email, first_name, status FROM user_registrations WHERE status = 'pending';

-- Test 4: Test role assignment
-- Run as: service_role or via function
SELECT assign_user_role('USER_ID_HERE'::UUID, 'leader');

-- Test 5: Verify user_roles unique constraint
SELECT user_id, COUNT(*) as role_count FROM user_roles GROUP BY user_id HAVING COUNT(*) > 1;
```

---

## Implementation Order

1. Run sections 1-2 (Fix RLS policies)
2. Run section 5 (Ensure proper indexes)
3. Run section 6 (Profile columns)
4. Run section 7 (user_registrations)
5. Run section 3-4 (UPSERT functions)
6. Run section 8 (Testing)

---

## Notes

- All `ON CONFLICT DO UPDATE` statements ensure UPSERT behavior
- RLS policies allow users to read their own data and admins to read all
- Service role can bypass RLS for backend operations
- Unique constraint on `user_id` in `user_roles` ensures only one role per user
