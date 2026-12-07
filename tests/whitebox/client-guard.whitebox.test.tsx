import React from 'react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import {
  getPhotoUrl,
  getToken,
  setToken,
  removeToken,
  api,
} from '@/src/lib/api';
import { ProtectedRoute } from '@/src/components/ProtectedRoute';
import { formatRupiah } from '@/src/utils/format';

// Mock useAuth untuk mengontrol seluruh cabang state autentikasi pada ProtectedRoute
const mockUseAuth = vi.fn();
vi.mock('@/src/contexts/AuthContext', () => ({
  useAuth: () => mockUseAuth(),
}));

describe('Whitebox Testing — Anggota 1: Client Utility & Route Guard', () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    vi.restoreAllMocks();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  /**
   * ID              : WB-01
   * Modul           : src/lib/api.ts -> getPhotoUrl()
   * Skenario        : Menguji seluruh cabang jalur (6 jalur independen CFG, V(G) = 6)
   * Input           : null, undefined, "", "http://...", "https://...", "/uploads/a.jpg", "uploads/a.jpg", "foo/bar.jpg"
   * Expected Result : null untuk falsy & format tak dikenal; URL utuh untuk http/https & /uploads/; diawali '/' untuk uploads/
   * Cabang Ditutup  : !photoUrl, startsWith('http://'), startsWith('https://'), startsWith('/uploads/'), startsWith('uploads/'), fallback null
   */
  describe('WB-01: getPhotoUrl() — CFG & Branch Coverage (V(G) = 6)', () => {
    it('mengembalikan null untuk input falsy (null, undefined, string kosong)', () => {
      expect(getPhotoUrl(null)).toBeNull();
      expect(getPhotoUrl(undefined)).toBeNull();
      expect(getPhotoUrl('')).toBeNull();
    });

    it('mengembalikan URL apa adanya untuk protokol http:// dan https://', () => {
      expect(getPhotoUrl('http://example.com/foto.jpg')).toBe('http://example.com/foto.jpg');
      expect(getPhotoUrl('https://cdn.example.com/foto.png')).toBe('https://cdn.example.com/foto.png');
    });

    it('mengembalikan path apa adanya jika diawali /uploads/', () => {
      expect(getPhotoUrl('/uploads/a.jpg')).toBe('/uploads/a.jpg');
    });

    it('menambahkan prefix "/" jika diawali uploads/ tanpa slash awal', () => {
      expect(getPhotoUrl('uploads/a.jpg')).toBe('/uploads/a.jpg');
    });

    it('mengembalikan null untuk format path yang tidak dikenali', () => {
      expect(getPhotoUrl('foo/bar.jpg')).toBeNull();
    });
  });

  /**
   * ID              : WB-02
   * Modul           : src/lib/api.ts -> setToken(), getToken(), removeToken()
   * Skenario        : Perpindahan storage token berdasarkan flag remember dan pembersihan token
   * Input           : token dengan remember=true, remember=false, lalu removeToken()
   * Expected Result : Token tersimpan di storage sesuai flag, storage lain dibersihkan, dan keduanya kosong setelah removeToken()
   * Cabang Ditutup  : if (remember) true branch, else branch, getToken fallback, removeToken cleanup
   */
  describe('WB-02: Token Management — Branch Coverage', () => {
    it('menyimpan token di localStorage saat remember=true dan menghapus sessionStorage', () => {
      sessionStorage.setItem('auth_token', 'old-session-token');
      setToken('token-local', true);

      expect(localStorage.getItem('auth_token')).toBe('token-local');
      expect(sessionStorage.getItem('auth_token')).toBeNull();
      expect(getToken()).toBe('token-local');
    });

    it('menyimpan token di sessionStorage saat remember=false dan menghapus localStorage', () => {
      localStorage.setItem('auth_token', 'old-local-token');
      setToken('token-session', false);

      expect(sessionStorage.getItem('auth_token')).toBe('token-session');
      expect(localStorage.getItem('auth_token')).toBeNull();
      expect(getToken()).toBe('token-session');
    });

    it('menghapus token dan auth_user dari kedua storage saat removeToken() dipanggil', () => {
      localStorage.setItem('auth_token', 't1');
      localStorage.setItem('auth_user', '{"id":"1"}');
      sessionStorage.setItem('auth_token', 't2');

      removeToken();

      expect(localStorage.getItem('auth_token')).toBeNull();
      expect(sessionStorage.getItem('auth_token')).toBeNull();
      expect(localStorage.getItem('auth_user')).toBeNull();
      expect(getToken()).toBeNull();
    });
  });

  /**
   * ID              : WB-03
   * Modul           : src/lib/api.ts -> request() via api.getSantriList()
   * Skenario        : Path & Error Handling pada HTTP client (200 OK, 401 Unauthorized, 500 JSON error, dan JSON parse gagal)
   * Input           : Mock fetch response status 200, 401, 500 ({ error }), dan 502 (json() reject)
   * Expected Result : 200 mengembalikan data; 401 memanggil removeToken & throw error; 500 melempar pesan server; parse gagal melempar "HTTP 502"
   * Cabang Ditutup  : !res.ok (false/true), res.status === 401, data?.error vs fallback HTTP status, .catch() pada res.json()
   */
  describe('WB-03: request() via api.getSantriList — Path & Error Handling', () => {
    it('mengembalikan data JSON saat HTTP 200 OK dan menyertakan Bearer token jika ada', async () => {
      setToken('jwt-valid', true);
      const mockFetch = vi.fn().mockResolvedValue({
        ok: true,
        status: 200,
        json: async () => [{ id: 's1', nama: 'Aisyah' }],
      });
      vi.stubGlobal('fetch', mockFetch);

      const res = await api.getSantriList();
      expect(res).toEqual([{ id: 's1', nama: 'Aisyah' }]);
      expect(mockFetch).toHaveBeenCalledWith(
        expect.stringContaining('/api/santri.php'),
        expect.objectContaining({
          method: 'GET',
          headers: expect.objectContaining({
            Authorization: 'Bearer jwt-valid',
          }),
        })
      );
    });

    it('menghapus token saat HTTP 401 Unauthorized dan melempar error', async () => {
      setToken('jwt-expired', true);
      const mockFetch = vi.fn().mockResolvedValue({
        ok: false,
        status: 401,
        json: async () => ({ error: 'Token tidak valid' }),
      });
      vi.stubGlobal('fetch', mockFetch);

      await expect(api.getSantriList()).rejects.toThrow('Token tidak valid');
      expect(getToken()).toBeNull();
    });

    it('melempar pesan error server saat HTTP 500 dengan payload JSON error', async () => {
      const mockFetch = vi.fn().mockResolvedValue({
        ok: false,
        status: 500,
        json: async () => ({ error: 'Internal Server Error DB' }),
      });
      vi.stubGlobal('fetch', mockFetch);

      await expect(api.getSantriList()).rejects.toThrow('Internal Server Error DB');
    });

    it('menggunakan fallback pesan "HTTP <status>" saat res.json() gagal di-parse', async () => {
      const mockFetch = vi.fn().mockResolvedValue({
        ok: false,
        status: 502,
        json: async () => {
          throw new SyntaxError('Unexpected token');
        },
      });
      vi.stubGlobal('fetch', mockFetch);

      await expect(api.getSantriList()).rejects.toThrow('HTTP 502');
    });
  });

  const renderProtectedRoute = (allowedRoles?: ('superadmin' | 'admin' | 'pengurus' | 'pengajar' | 'wali')[]) => {
    return render(
      <MemoryRouter initialEntries={['/admin']}>
        <Routes>
          <Route element={<ProtectedRoute allowedRoles={allowedRoles} />}>
            <Route path="/admin" element={<div>Halaman Admin Terproteksi</div>} />
          </Route>
          <Route path="/login" element={<div>Halaman Login</div>} />
          <Route path="/wali" element={<div>Halaman Wali</div>} />
        </Routes>
      </MemoryRouter>
    );
  };

  /**
   * ID              : WB-04
   * Modul           : src/components/ProtectedRoute.tsx
   * Skenario        : Menguji cabang loading spinner dan redirect ke /login saat user null
   * Input           : (1) loading=true; (2) loading=false, user=null
   * Expected Result : (1) Spinner dirender; (2) Redirect ke /login
   * Cabang Ditutup  : if (loading || waitingForRole), if (!user)
   */
  describe('WB-04: ProtectedRoute — Loading & Unauthenticated Branch', () => {
    it('merender spinner loading saat loading=true', () => {
      mockUseAuth.mockReturnValue({
        user: null,
        role: null,
        loading: true,
        isSuperAdmin: false,
      });

      const { container } = renderProtectedRoute(['admin']);
      expect(container.querySelector('.animate-spin')).toBeInTheDocument();
      expect(screen.queryByText('Halaman Admin Terproteksi')).not.toBeInTheDocument();
    });

    it('mengarahkan ke /login saat loading=false dan user=null', () => {
      mockUseAuth.mockReturnValue({
        user: null,
        role: null,
        loading: false,
        isSuperAdmin: false,
      });

      renderProtectedRoute(['admin']);
      expect(screen.getByText('Halaman Login')).toBeInTheDocument();
    });
  });

  /**
   * ID              : WB-05
   * Modul           : src/components/ProtectedRoute.tsx
   * Skenario        : Menguji cabang RBAC (Role-Based Access Control) untuk wali, superadmin, dan admin
   * Input           : role='wali' akses ['admin']; role='superadmin' akses ['admin']; role='admin' akses ['admin']
   * Expected Result : wali diarahkan ke /wali; superadmin dan admin berhasil merender <Outlet />
   * Cabang Ditutup  : if (!isAllowed && role), isSuperAdmin && allowedRoles.includes('admin'), allowedRoles.includes(role), return <Outlet />
   */
  describe('WB-05: ProtectedRoute — RBAC Branch & Path Coverage', () => {
    it('mengarahkan role "wali" ke /wali saat mencoba mengakses rute ["admin"]', () => {
      mockUseAuth.mockReturnValue({
        user: { id: 'u1' },
        role: 'wali',
        loading: false,
        isSuperAdmin: false,
      });

      renderProtectedRoute(['admin']);
      expect(screen.getByText('Halaman Wali')).toBeInTheDocument();
    });

    it('mengizinkan "superadmin" mengakses rute ["admin"] dan merender <Outlet />', () => {
      mockUseAuth.mockReturnValue({
        user: { id: 'u0' },
        role: 'superadmin',
        loading: false,
        isSuperAdmin: true,
      });

      renderProtectedRoute(['admin']);
      expect(screen.getByText('Halaman Admin Terproteksi')).toBeInTheDocument();
    });

    it('mengizinkan "admin" mengakses rute ["admin"] dan merender <Outlet />', () => {
      mockUseAuth.mockReturnValue({
        user: { id: 'u2' },
        role: 'admin',
        loading: false,
        isSuperAdmin: false,
      });

      renderProtectedRoute(['admin']);
      expect(screen.getByText('Halaman Admin Terproteksi')).toBeInTheDocument();
    });
  });

  /**
   * ID              : WB-06
   * Modul           : src/utils/format.ts -> formatRupiah()
   * Skenario        : Statement & Branch Coverage pada pemformatan mata uang IDR
   * Input           : 0, 150000, -25000
   * Expected Result : "Rp 0", "Rp 150.000", "-Rp 25.000" (setelah normalisasi non-breaking space Intl)
   * Cabang Ditutup  : Angka nol, positif, dan negatif pada Intl.NumberFormat('id-ID')
   */
  describe('WB-06: formatRupiah() — Statement & Branch Coverage', () => {
    const normalizeSpaces = (str: string) => str.replace(/\u00a0/g, ' ');

    it('memformat angka 0, positif, dan negatif ke format Rupiah Indonesia', () => {
      expect(normalizeSpaces(formatRupiah(0))).toBe('Rp 0');
      expect(normalizeSpaces(formatRupiah(150000))).toBe('Rp 150.000');
      expect(normalizeSpaces(formatRupiah(-25000))).toBe('-Rp 25.000');
    });
  });
});
