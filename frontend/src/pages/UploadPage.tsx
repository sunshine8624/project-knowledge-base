import SettingPanel from '../components/SettingPanel'
import FileUploader from '../components/FileUploader'
import ModelSelector from '../components/ModelSelector'

export default function UploadPage() {
  return (
    <div className="flex flex-col gap-6">
      <h2 className="text-2xl font-semibold text-gray-900 font-[Poppins]">上传文档</h2>
      <SettingPanel />
      <div className="bg-white border border-gray-200 rounded-xl p-5 shadow-sm"><ModelSelector usage="upload" /></div>
      <FileUploader />
    </div>
  )
}
