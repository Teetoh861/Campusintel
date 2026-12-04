import ScreenPage from '../page'
export const dynamic='force-dynamic'
export const metadata={title:'Orientation quiz presentation | CampusIntell',robots:{index:false,follow:false}}
/** A credential-free event path survives the shared sign-in return guard. */
export default async function EventScreenPage({params}: {params: Promise<{event: string}>}) {
  const {event}=await params
  return ScreenPage({searchParams:Promise.resolve({event})})
}
