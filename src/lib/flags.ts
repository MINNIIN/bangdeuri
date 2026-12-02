/**
 * 로그인 켜고 끄기 (VITE_LOGIN). 빌드할 때 박히니 바꾸면 다시 배포해야 한다.
 * - 비어 있거나 on: 지금처럼 방을 만들려면 로그인 화면을 거친다
 * - off: 로그인 화면 없이 바로 시작한다 (뒤에서 익명 계정을 만든다. Supabase에서 Allow anonymous sign-ins를 켜 둬야 한다)
 */
export const parseLoginRequired = (value: string | undefined) => !/^(off|false|0|no)$/i.test((value ?? '').trim())

export const LOGIN_REQUIRED = parseLoginRequired(import.meta.env.VITE_LOGIN as string | undefined)
