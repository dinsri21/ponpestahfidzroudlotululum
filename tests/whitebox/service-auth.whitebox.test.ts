import { describe, it, expect, vi, beforeEach } from 'vitest';
import { mapGaleriFromDb } from '@/src/constants/galeriItems';
import { dataService } from '@/src/services/data';
import { api } from '@/src/lib/api';
import { MOCK_PUTRI_SANTRI } from '@/src/data/mockPutriSantri';
import { jwtSign, jwtVerify } from '@/local-server/auth';

describe('Whitebox Testing — Anggota 2: Data Service & JWT Security', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  /**
   * ID              : WB-07
   * Modul           : src/constants/galeriItems.ts -> mapGaleriFromDb()
   * Skenario        : Menguji cabang deteksi nama file timestamp mentah vs judul normal vs array kosong
   * Input           : (1) title "1781411983510-abc.jpg"; (2) title "Wisuda Tahfidz"; (3) []
   * Expected Result : Timestamp otomatis diganti "Dokumentasi Kegiatan Santri 1"; judul normal dipertahankan; [] mengembalikan []
   * Cabang Ditutup  : isRawUploadFilename(true/false), fallback description/category, (items || []).map
   */
  describe('WB-07: mapGaleriFromDb() — Branch Coverage', () => {
    it('mengubah title berformat timestamp upload menjadi "Dokumentasi Kegiatan Santri 1"', () => {
      const result = mapGaleriFromDb([
        {
          id: 'g1',
          title: '1781411983510-abc.jpg',
          description: '1781411983510-desc.jpg',
          image_url: '/uploads/galeri/1781411983510-abc.jpg',
        },
      ]);

      expect(result).toHaveLength(1);
      expect(result[0].title).toBe('Dokumentasi Kegiatan Santri 1');
      expect(result[0].category).toBe('Kegiatan');
      expect(result[0].description).toBe(
        'Dokumentasi kegiatan dan pembelajaran santri Pondok Pesantren Tahfidz Putri Roudlotul Ulum'
      );
    });

    it('mempertahankan judul dan deskripsi normal jika bukan nama file timestamp', () => {
      const result = mapGaleriFromDb([
        {
          id: 'g2',
          title: 'Wisuda Tahfidz 30 Juz',
          category: 'Prestasi',
          caption: 'Acara wisuda tahunan',
          image_url: '/uploads/galeri/wisuda.jpg',
        },
      ]);

      expect(result[0]).toEqual({
        id: 'g2',
        title: 'Wisuda Tahfidz 30 Juz',
        category: 'Prestasi',
        image: '/uploads/galeri/wisuda.jpg',
        description: 'Acara wisuda tahunan',
      });
    });

    it('mengembalikan array kosong jika input []', () => {
      expect(mapGaleriFromDb([])).toEqual([]);
    });
  });

  /**
   * ID              : WB-08
   * Modul           : src/services/data.ts -> dataService.getSantriList()
   * Skenario        : Menguji cabang penggabungan MOCK_PUTRI_SANTRI dan catch fallback saat API error
   * Input           : (1) API return hanya santri putra; (2) API return sudah ada santri putri; (3) API throw Error
   * Expected Result : (1) Putra + MOCK_PUTRI_SANTRI; (2) Data API dikembalikan langsung; (3) Fallback ke MOCK_PUTRI_SANTRI
   * Cabang Ditutup  : !hasPutri (true/false), catch fallback
   */
  describe('WB-08: dataService.getSantriList() — Branch & Catch Path', () => {
    it('menggabungkan MOCK_PUTRI_SANTRI jika hasil API belum memiliki kategori "putri"', async () => {
      vi.spyOn(api, 'getSantriList').mockResolvedValue([
        { id: 'p1', nama: 'Ahmad' },
      ]);

      const result = await dataService.getSantriList();
      expect(result).toHaveLength(1 + MOCK_PUTRI_SANTRI.length);
      expect(result[0]).toEqual({ id: 'p1', nama: 'Ahmad', kategori: 'putra' });
    });

    it('mengembalikan list apa adanya jika sudah terdapat santri kategori "putri"', async () => {
      const apiData = [{ id: 'pt1', nama: 'Fatimah', kategori: 'putri' }];
      vi.spyOn(api, 'getSantriList').mockResolvedValue(apiData);

      const result = await dataService.getSantriList();
      expect(result).toEqual(apiData);
    });

    it('melakukan fallback ke MOCK_PUTRI_SANTRI saat API melempar exception', async () => {
      vi.spyOn(api, 'getSantriList').mockRejectedValue(new Error('Network down'));

      const result = await dataService.getSantriList();
      expect(result).toEqual(MOCK_PUTRI_SANTRI);
    });
  });

  /**
   * ID              : WB-09
   * Modul           : src/services/data.ts -> dataService.getAgenda()
   * Skenario        : Menguji normalisasi is_active (1, '1', 0, false) dan filter activeOnly true/false
   * Input           : Array agenda dengan variasi is_active [1, '1', 0, false] untuk activeOnly=true dan activeOnly=false
   * Expected Result : activeOnly=true hanya mengembalikan 2 item aktif; activeOnly=false mengembalikan semua 4 item
   * Cabang Ditutup  : is_active === true || === 1 || === '1', activeOnly ? filter : all
   */
  describe('WB-09: dataService.getAgenda() — Branch Coverage', () => {
    const sampleAgenda = [
      { id: 'a1', title: 'Agenda 1', is_active: 1, photo_url: '/img/1.jpg' },
      { id: 'a2', title: 'Agenda 2', is_active: '1', image_url: '/img/2.jpg' },
      { id: 'a3', title: 'Agenda 3', is_active: 0 },
      { id: 'a4', title: 'Agenda 4', is_active: false },
    ];

    it('memfilter hanya agenda aktif saat activeOnly=true', async () => {
      vi.spyOn(api, 'getAgenda').mockResolvedValue(sampleAgenda);

      const result = await dataService.getAgenda(true);
      expect(result).toHaveLength(2);
      expect(result.map((r) => r.id)).toEqual(['a1', 'a2']);
      expect(result.every((r) => r.is_active === true)).toBe(true);
    });

    it('mengembalikan seluruh agenda (aktif & nonaktif) saat activeOnly=false', async () => {
      vi.spyOn(api, 'getAgenda').mockResolvedValue(sampleAgenda);

      const result = await dataService.getAgenda(false);
      expect(result).toHaveLength(4);
      expect(result.map((r) => r.is_active)).toEqual([true, true, false, false]);
    });
  });

  /**
   * ID              : WB-10
   * Modul           : local-server/auth.ts -> jwtSign() & jwtVerify()
   * Skenario        : Path Testing lengkap sesuai 6 jalur independen CFG jwtVerify()
   * Input           : (1) ""; (2) "abc"; (3) signature diubah; (4) payload base64 non-JSON yang ditandatangani; (5) exp=-10; (6) token sah
   * Expected Result : 5 jalur invalid mengembalikan null; 1 jalur sah mengembalikan payload user
   * Cabang Ditutup  : !token, parts.length !== 3, timingSafeEqual false, JSON.parse catch, exp < now, valid return
   */
  describe('WB-10: jwtSign() & jwtVerify() — Path Testing CFG (6 Jalur)', () => {
    const baseUser = {
      id: 'usr-1',
      email: 'admin@tahfidzru.id',
      role: 'admin' as const,
      unit: 'putri' as const,
      full_name: 'Admin Putri',
    };

    it('mengembalikan null untuk token kosong (jalur 1: !token)', () => {
      expect(jwtVerify('')).toBeNull();
    });

    it('mengembalikan null jika token tidak terdiri dari 3 segmen (jalur 2: parts.length !== 3)', () => {
      expect(jwtVerify('abc')).toBeNull();
      expect(jwtVerify('header.payload')).toBeNull();
    });

    it('mengembalikan null jika signature token diubah/palsu (jalur 3: timingSafeEqual gagal)', () => {
      const valid = jwtSign(baseUser);
      const [h, b, s] = valid.split('.');
      const tamperedSig = (s[0] === 'a' ? 'b' : 'a') + s.slice(1);
      expect(jwtVerify(`${h}.${b}.${tamperedSig}`)).toBeNull();
    });

    it('mengembalikan null jika payload bukan JSON valid meski signature cocok (jalur 4: catch JSON.parse)', async () => {
      const crypto = await import('node:crypto');
      const header = Buffer.from(JSON.stringify({ typ: 'JWT', alg: 'HS256' })).toString('base64url');
      const badBody = Buffer.from('not-valid-json').toString('base64url');
      const secret = process.env.JWT_SECRET || 'tahfidzru-sqa-local-dev-secret-only';
      const sig = crypto
        .createHmac('sha256', secret)
        .update(`${header}.${badBody}`)
        .digest('base64url');

      expect(jwtVerify(`${header}.${badBody}.${sig}`)).toBeNull();
    });

    it('mengembalikan null jika token sudah kedaluwarsa (jalur 5: exp < now)', () => {
      const expiredToken = jwtSign(baseUser, -10);
      expect(jwtVerify(expiredToken)).toBeNull();
    });

    it('mengembalikan payload user yang didekode jika token sah (jalur 6: valid)', () => {
      const validToken = jwtSign(baseUser, 3600);
      const decoded = jwtVerify(validToken);

      expect(decoded).not.toBeNull();
      expect(decoded?.id).toBe(baseUser.id);
      expect(decoded?.email).toBe(baseUser.email);
      expect(decoded?.role).toBe(baseUser.role);
    });
  });

  /**
   * ID              : WB-11
   * Modul           : src/services/data.ts -> dataService.getDashboardStats()
   * Skenario        : Menguji cabang sukses API vs catch fallback default
   * Input           : (1) API return objek stats valid; (2) API throw Error
   * Expected Result : (1) Mengembalikan data API; (2) Mengembalikan fallback default (santriCount: 55, userCount: 48)
   * Cabang Ditutup  : if (data && typeof data === 'object' && data.santriCount !== undefined), catch fallback
   */
  describe('WB-11: dataService.getDashboardStats() — Catch Fallback Path', () => {
    it('mengembalikan objek statistik dari API saat request berhasil', async () => {
      const mockStats = {
        santriCount: 120,
        userCount: 85,
        pendingTransactions: 3,
        recentTahfidz: [{ id: 't1' }],
        upcomingAgenda: [{ id: 'a1' }],
      };
      vi.spyOn(api, 'getDashboardStats').mockResolvedValue(mockStats);

      const result = await dataService.getDashboardStats();
      expect(result).toEqual(mockStats);
    });

    it('mengembalikan data fallback default saat API melempar error', async () => {
      vi.spyOn(api, 'getDashboardStats').mockRejectedValue(new Error('Timeout'));

      const result = await dataService.getDashboardStats();
      expect(result).toEqual({
        santriCount: 55,
        userCount: 48,
        pendingTransactions: 0,
        recentTahfidz: [],
        upcomingAgenda: [],
      });
    });
  });
});
