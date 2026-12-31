<script setup lang="ts">
const router = useRouter()
const route = useRoute('/article/[id]')

function goBack() {
  // 直接访问详情时没有站内上一页，避免退回其他站点。
  if (router.options.history.state.back)
    router.back()
  else
    router.replace('/')
}
</script>

<template>
  <div mb-2 text-5 font-bold>
    Article {{ route.params.id }}
  </div>
  <button btn type="button" @click="goBack">
    go back
  </button>
</template>
