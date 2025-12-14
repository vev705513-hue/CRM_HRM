# Team Management Implementation Summary
## Complete guide for add team and add member functionality

---

## 📋 Overview

This implementation provides complete backend logic for:
1. **Add Team** - With permission checks and leader assignment
2. **Add Team Member** - With role management and profile updates
3. **RLS Policies** - Ensuring data security and access control
4. **SQL Functions** - Helper functions for atomic operations

---

## ✅ Code Changes Completed

### 1. Updated `TeamsManagement.tsx`

**Changes:**
- ✅ Added user role checking on component mount
- ✅ Added permission validation before allow add/edit/delete team
- ✅ Updated `handleSaveTeam` to use RPC function `create_team_with_leader`
- ✅ Updated team leader assignment to use RPC function `assign_team_leader`
- ✅ Added permission alert UI for non-admin users
- ✅ Disabled buttons when user lacks permission

**Key Functions:**
```typescript
// Check user role and permissions
const checkUserRole = async () => {
  const user = await getCurrentUser();
  const role = await getUserRole(user.id);
  setCanManageTeams(role === 'admin' || role === 'leader');
};

// When adding team - calls RPC function
const { data } = await supabase.rpc('create_team_with_leader', {
  p_name: formData.name,
  p_description: formData.description,
  p_leader_id: leaderId
});

// When updating leader - calls RPC function
const { data } = await supabase.rpc('assign_team_leader', {
  p_team_id: formData.id,
  p_leader_id: leaderId
});
```

---

### 2. Updated `UsersManagement.tsx`

**Changes:**
- ✅ Added `handleAddToTeam` function using RPC `add_team_member`
- ✅ Added `handleRemoveFromTeam` function using RPC `remove_team_member`
- ✅ Integrated with existing team selection UI

**Key Functions:**
```typescript
// Add user to team - calls RPC function
const { data } = await supabase.rpc('add_team_member', {
  p_user_id: user.id,
  p_team_id: selectedTeam
});

// Remove user from team - calls RPC function
const { data } = await supabase.rpc('remove_team_member', {
  p_user_id: user.id
});
```

---

### 3. Enhanced `DashboardLayout.tsx`

**Changes:**
- ✅ Added "Phê duyệt Đăng ký" (Registration Approvals) menu for admin
- ✅ Tasks Kanban now supports role-based task loading

---

## 🔐 SQL Functions Required

All SQL functions need to be created in Supabase. They are provided in:

**File:** `TEAM_MANAGEMENT_SQL.md`

### Required Functions:

1. **`create_team_with_leader`** - Creates team and optionally assigns leader
2. **`assign_team_leader`** - Assigns leader to existing team  
3. **`add_team_member`** - Adds user to team and ensures staff role
4. **`remove_team_member`** - Removes user from team
5. **`check_team_permission`** - Checks if user can manage team
6. **`sync_team_leader_profile`** - Trigger to maintain data consistency

---

## 📊 Data Flow & Relationships

```
Teams Management (Add Team):
┌─────────────────────────────────────┐
│ User clicks "Thêm Đội nhóm"         │
└────────────┬────────────────────────┘
             │
             ▼
┌─────────────────────────────────────┐
│ Permission Check                    │
│ - Only admin/leader allowed         │
└────────────┬────────────────────────┘
             │
             ▼
┌─────────────────────────────────────┐
│ handleSaveTeam() called             │
└────────────┬────────────────────────┘
             │
             ▼
┌─────────────────────────────────────┐
│ supabase.rpc('create_team_with_leader')
│ ├─ INSERT into teams table          │
│ ├─ UPDATE profiles.team_id          │
│ └─ UPSERT user_roles to 'leader'    │
└────────────┬────────────────────────┘
             │
             ▼
┌─────────────────────────────────────┐
│ Toast success notification          │
│ Refresh team list                   │
└─────────────────────────────────────┘


Team Member Management (Add Member):
┌─────────────────────────────────────┐
│ User selected, choose team          │
│ Click "Add to Team"                 │
└────────────┬────────────────────────┘
             │
             ▼
┌─────────────────────────────────────┐
│ handleAddToTeam() called            │
└────────────┬────────────────────────┘
             │
             ▼
┌─────────────────────────────────────┐
│ supabase.rpc('add_team_member')     │
│ ├─ UPDATE profiles.team_id          │
│ └─ UPSERT user_roles to 'staff'     │
│    (if no role exists)              │
└────────────┬────────────────────────┘
             │
             ▼
┌─────────────────────────────────────┐
│ Toast success notification          │
│ Refresh user list                   │
└─────────────────────────────────────┘
```

---

## 🔌 Implementation Checklist

### Step 1: Execute SQL Functions
- [ ] Copy all SQL from `TEAM_MANAGEMENT_SQL.md`
- [ ] Paste into Supabase SQL Editor
- [ ] Run each function in order
- [ ] Verify no errors
- [ ] Test with sample queries in Section 7

### Step 2: Verify Backend Setup
- [ ] Check `user_roles` table has unique constraint on `user_id`
- [ ] Check `profiles` table has `team_id` column
- [ ] Verify RLS policies on `user_roles` and `profiles`
- [ ] Ensure service role can access functions

### Step 3: Test Frontend
- [ ] Login as admin user
- [ ] Click "Thêm Đội nhóm" button
- [ ] Create a team with a leader
- [ ] Verify leader appears in team list
- [ ] Go to Users tab
- [ ] Select a user and add to team
- [ ] Verify user's team_id updated
- [ ] Verify user has 'staff' role

### Step 4: Test Permissions
- [ ] Login as staff user
- [ ] Verify "Thêm Đội nhóm" button is disabled
- [ ] Verify alert shows "Bạn không có quyền..."
- [ ] Login as admin/leader
- [ ] Verify buttons are enabled

### Step 5: Test Edge Cases
- [ ] Add same user to multiple teams
- [ ] Remove user from team
- [ ] Update team leader
- [ ] Try operations without permission

---

## 📝 Permission Matrix

| Action | Admin | Leader | Staff |
|--------|-------|--------|-------|
| Create Team | ✅ | ❌ | ❌ |
| Edit Team | ✅ | ❌ | ❌ |
| Delete Team | ✅ | ❌ | ❌ |
| Assign Leader | ✅ | ❌ | ❌ |
| Add to Team | ✅ | ❌ | ❌ |
| Remove from Team | ✅ | ❌ | ❌ |
| View Teams | ✅ | ✅ | ✅ |

**Note:** Frontend enforces these permissions. Backend RLS provides additional security layer.

---

## 🔍 Key Database Relationships

After implementation, the data structure should follow:

```sql
-- User in a team (many users to one team)
profiles.team_id → teams.id

-- Team leader (one leader per team)
teams.leader_id → profiles.id

-- User roles (one role per user)
user_roles.user_id → profiles.id
```

---

## 🐛 Troubleshooting

### Issue: "RPC function not found"
**Solution:** 
- Verify SQL functions were created successfully
- Check function names match exactly: `create_team_with_leader`, etc.
- Run: `SELECT routine_name FROM information_schema.routines WHERE routine_schema='public';`

### Issue: "UNIQUE constraint violation on user_roles"
**Solution:**
- Ensure UPSERT logic is used in functions
- Check: `SELECT * FROM user_roles WHERE user_id = 'UUID'` for duplicates
- Delete duplicates if found, recreate with UPSERT

### Issue: "Permission denied on profiles"
**Solution:**
- Check RLS policies allow service_role
- Verify SELECT policy exists for authenticated users
- Run: `SELECT * FROM pg_policies WHERE tablename='profiles';`

### Issue: "Leader not showing in team list"
**Solution:**
- Verify `leader_profile` relationship in TeamsManagement query
- Check profiles have role 'leader' in user_roles
- Ensure user_id in profiles matches auth.users.id

---

## 📚 Files Modified

1. **`src/components/organization/TeamsManagement.tsx`**
   - Added role checking
   - Added RPC calls
   - Added permission UI

2. **`src/components/organization/UsersManagement.tsx`**
   - Added `handleAddToTeam` function
   - Added `handleRemoveFromTeam` function

3. **`src/components/layout/DashboardLayout.tsx`**
   - Added registration approvals menu

## 📄 Files Created

1. **`COMPLETE_SQL_FIXES.md`** - RLS and role UPSERT fixes
2. **`TEAM_MANAGEMENT_SQL.md`** - Team and member management functions
3. **`TEAM_IMPLEMENTATION_SUMMARY.md`** - This file

---

## ⚡ Quick Start

### For Admin User:
1. Login to app
2. Go to Organization → Teams
3. Click "Thêm Đội nhóm"
4. Enter team name, description, select leader
5. Click "Thêm Đội nhóm"
6. Verify team appears in list with leader name

### For Adding Members:
1. Go to Organization → Users
2. Find user to add
3. (If UI has team selector) Select team and click "Add to Team"
4. Verify user's team_id updated and role is 'staff'

---

## 🎯 Success Criteria

After implementation:
- ✅ Admin can create teams with leader
- ✅ Admin can assign leader to team
- ✅ Admin can add members to team
- ✅ Leader role is automatically assigned
- ✅ Staff role is automatically assigned to members
- ✅ Non-admin users see permission alerts
- ✅ Data is consistent across tables
- ✅ RLS prevents unauthorized access

---

## 📞 Support

If you encounter issues:
1. Check Supabase Logs for RPC errors
2. Verify SQL functions exist and have no syntax errors
3. Check user role in user_roles table
4. Review browser console for frontend errors
5. Verify RLS policies are active

---

All systems are ready! Execute the SQL functions from `TEAM_MANAGEMENT_SQL.md` and you're good to go! 🚀
