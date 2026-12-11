package store

import (
	"context"
	"sort"
	"sync"
)

// Memory is the deterministic development and end-to-end test store. Production
// wiring uses Mongo; both implementations satisfy the same contract.
type Memory struct {
	mu       sync.RWMutex
	accounts map[string]Account
	sessions map[string]Session
	files    map[string]File
}

func NewMemory() *Memory {
	return &Memory{accounts: map[string]Account{}, sessions: map[string]Session{}, files: map[string]File{}}
}

func (m *Memory) AccountByID(_ context.Context, id string) (Account, error) {
	m.mu.RLock()
	defer m.mu.RUnlock()
	account, ok := m.accounts[id]
	if !ok {
		return Account{}, ErrNotFound
	}
	return cloneAccount(account), nil
}

func (m *Memory) AccountByPhone(ctx context.Context, phone string) (Account, error) {
	return m.accountBy(ctx, func(account Account) bool { return account.Phone == phone && phone != "" })
}

func (m *Memory) AccountByEmail(ctx context.Context, email string) (Account, error) {
	return m.accountBy(ctx, func(account Account) bool { return account.Email == email && email != "" })
}

func (m *Memory) accountBy(_ context.Context, matches func(Account) bool) (Account, error) {
	m.mu.RLock()
	defer m.mu.RUnlock()
	for _, account := range m.accounts {
		if matches(account) {
			return cloneAccount(account), nil
		}
	}
	return Account{}, ErrNotFound
}

func (m *Memory) InsertAccount(_ context.Context, account Account) error {
	m.mu.Lock()
	defer m.mu.Unlock()
	for _, existing := range m.accounts {
		if account.Phone != "" && existing.Phone == account.Phone || account.Email != "" && existing.Email == account.Email {
			return ErrConflict
		}
	}
	m.accounts[account.ID] = cloneAccount(account)
	return nil
}

func (m *Memory) UpdateAccount(_ context.Context, account Account) error {
	m.mu.Lock()
	defer m.mu.Unlock()
	if _, ok := m.accounts[account.ID]; !ok {
		return ErrNotFound
	}
	m.accounts[account.ID] = cloneAccount(account)
	return nil
}

func (m *Memory) InsertSession(_ context.Context, session Session) error {
	m.mu.Lock()
	defer m.mu.Unlock()
	m.sessions[session.TokenHash] = session
	return nil
}

func (m *Memory) SessionByTokenHash(_ context.Context, hash string) (Session, error) {
	m.mu.RLock()
	defer m.mu.RUnlock()
	session, ok := m.sessions[hash]
	if !ok {
		return Session{}, ErrNotFound
	}
	return session, nil
}

func (m *Memory) DeleteSession(_ context.Context, hash string) error {
	m.mu.Lock()
	defer m.mu.Unlock()
	delete(m.sessions, hash)
	return nil
}

func (m *Memory) InsertFile(_ context.Context, file File) error {
	m.mu.Lock()
	defer m.mu.Unlock()
	for _, existing := range m.files {
		if existing.OwnerID == file.OwnerID && existing.IdempotencyKey == file.IdempotencyKey {
			return ErrConflict
		}
	}
	m.files[file.ID] = file
	return nil
}

func (m *Memory) FileByID(_ context.Context, id string) (File, error) {
	m.mu.RLock()
	defer m.mu.RUnlock()
	file, ok := m.files[id]
	if !ok {
		return File{}, ErrNotFound
	}
	return file, nil
}

func (m *Memory) FileByIdempotencyKey(_ context.Context, ownerID, key string) (File, error) {
	m.mu.RLock()
	defer m.mu.RUnlock()
	for _, file := range m.files {
		if file.OwnerID == ownerID && file.IdempotencyKey == key {
			return file, nil
		}
	}
	return File{}, ErrNotFound
}

func (m *Memory) ListFiles(_ context.Context, ownerID string, offset, limit int) ([]File, error) {
	m.mu.RLock()
	defer m.mu.RUnlock()
	files := make([]File, 0)
	for _, file := range m.files {
		if file.OwnerID == ownerID {
			files = append(files, file)
		}
	}
	sort.Slice(files, func(i, j int) bool { return files[i].CreatedAt.After(files[j].CreatedAt) })
	if offset >= len(files) {
		return []File{}, nil
	}
	end := min(offset+limit, len(files))
	return append([]File(nil), files[offset:end]...), nil
}

func (m *Memory) DeleteFile(_ context.Context, id string) error {
	m.mu.Lock()
	defer m.mu.Unlock()
	delete(m.files, id)
	return nil
}

func cloneAccount(account Account) Account {
	account.Roles = append([]string(nil), account.Roles...)
	return account
}
