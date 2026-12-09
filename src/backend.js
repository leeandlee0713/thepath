import {createClient} from '@supabase/supabase-js';
import {SUPABASE_URL, SUPABASE_KEY} from './config.js';

export function columnFromRow(row) {
  if (Array.isArray(row)) row = row[0];
  if (!row?.id || !row.doc || !Number.isInteger(row.version)) throw new Error('서버의 저장 응답을 확인하지 못했습니다. 원고를 유지하고 다시 시도해 주세요.');
  return {...row.doc, id: row.id, status: row.status, createdAt: row.created_at,
    updatedAt: row.updated_at, publishedAt: row.published_at, _version: row.version};
}

export function readableError(error) {
  const text = error?.message || String(error);
  if (/THEPATH_CONFLICT/.test(text)) return '다른 기기에서 이 글이 변경되었습니다. 현재 원고를 백업하고 새로 불러와 주세요.';
  if (/THEPATH_FORBIDDEN|row-level security|permission denied/i.test(text)) return '관리자 권한이 필요합니다. 다시 로그인해 주세요.';
  if (/Invalid login credentials/i.test(text)) return '이메일 또는 비밀번호를 확인해 주세요.';
  if (/Email not confirmed/i.test(text)) return '이메일의 확인 링크를 누른 뒤 로그인해 주세요.';
  if (/THEPATH_TOO_LARGE/.test(text)) return '글과 이미지의 합계는 12MB 이하로 저장해 주세요.';
  if (/THEPATH_INVALID/.test(text)) return '필수 정보와 이미지, 본문을 확인해 주세요.';
  if (/Failed to fetch|fetch failed|NetworkError/i.test(text)) return '서버에 연결하지 못했습니다. 인터넷 연결을 확인하고 다시 시도해 주세요.';
  return text;
}

export function createBackend(client) {
  const unwrap = ({data, error}) => {if (error) throw new Error(readableError(error)); return data;};
  return {
    async load() {
      const rows = [];
      for (let from = 0; ; from += 100) {
        const page = unwrap(await client.from('thepath_columns')
          .select('id,status,doc,version,created_at,updated_at,published_at')
          .order('created_at', {ascending:false}).order('id').range(from,from+99));
        rows.push(...page.map(columnFromRow));
        if (page.length < 100) return rows;
      }
    },
    async access() {
      const {data:{session}} = await client.auth.getSession();
      if (!session) return {user:null,isEditor:false};
      const result = await client.auth.getUser();
      if (result.error || !result.data.user) return {user:null,isEditor:false};
      const allowed = unwrap(await client.rpc('thepath_editor_access'));
      return {user:result.data.user,isEditor:allowed===true};
    },
    async save(doc, expectedVersion = null, draftId = null, draftVersion = null) {
      const {_version, ...clean} = doc;
      if (new TextEncoder().encode(JSON.stringify(clean)).length > 12_000_000) throw new Error('글과 이미지의 합계는 12MB 이하로 저장해 주세요.');
      return columnFromRow(unwrap(await client.rpc('thepath_save_column', {
        p_doc:clean,p_expected_version:expectedVersion,p_draft_id:draftId,p_draft_version:draftVersion,
      })));
    },
    async remove(id, version) {unwrap(await client.rpc('thepath_delete_column',{p_id:id,p_expected_version:version}));},
    async login(email,password) {unwrap(await client.auth.signInWithPassword({email,password}));},
    async register(email,password) {
      return unwrap(await client.auth.signUp({email,password,options:{emailRedirectTo:location.href.split('#')[0]}}));
    },
    async logout() {unwrap(await client.auth.signOut({scope:'local'}));},
    onAuthChange(callback) {
      return client.auth.onAuthStateChange(() => setTimeout(callback,0));
    },
  };
}

export const backend = createBackend(createClient(SUPABASE_URL,SUPABASE_KEY,{
  auth:{storageKey:'thepath-auth',persistSession:true,autoRefreshToken:true,detectSessionInUrl:true},
}));
