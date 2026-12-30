<template>
  <GenericImportModal
    :isOpen="show"
    title="Tautkan Massal Produk (Excel)"
    templateUrl="/media/bulk-link-template"
    templateFilename="Template_Tautkan_Media.xlsx"
    uploadUrl="/media/bulk-link-excel"
    jobType="LINK_MEDIA_EXCEL"
    :instructions="['Gunakan file .xlsx atau .csv (format .xls lama tidak didukung)', 'Isi kolom SKU dan Image_URL sesuai template', 'Pastikan URL atau key R2 gambar (dapat disalin dari Galeri Media) benar-benar ada']"
    @close="$emit('close')"
    @success="$emit('uploaded')"
  />
</template>

<script setup>
import GenericImportModal from '@/components/shared/GenericImportModal.vue'

defineProps({
  show: Boolean
})

defineEmits(['close', 'uploaded'])
</script>

