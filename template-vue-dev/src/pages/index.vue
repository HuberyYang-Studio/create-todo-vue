<script setup lang="ts">
import Prism from 'prismjs'
import 'prismjs/components/prism-scss.min.js'
import 'prismjs/themes/prism-okaidia.css'

const id = ref(0)
const useUnocss = ref(true)
const example = useTemplateRef<HTMLElement>('example')
const language = computed(() => useUnocss.value ? 'markup' : 'scss')
const code = computed(() => useUnocss.value
  ? `<div overflow-hidden text-ellipsis text-nowrap>
  这一行文本刻意写得比容器宽…
</div>`
  : `// src/styles/variables.scss
@mixin text-overflow-ellipsis {
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

// src/pages/index.vue
.text-overflow {
  @include text-overflow-ellipsis();
}`)

function highlight() {
  if (example.value)
    Prism.highlightElement(example.value)
}

onMounted(highlight)
watch(useUnocss, highlight, { flush: 'post' })
</script>

<template>
  <div w-full flex="~ col items-center">
    <div flex="~ justify-center items-center" gap-2>
      <button btn type="button" aria-label="减少文章编号" @click="id--">
        -
      </button>
      <RouterLink
        class="cursor-pointer font-bold underline underline-offset-3 decoration-dashed transition-duration-250 transition-property-color hover:color-#646cff"
        :to="`/article/${id}`"
      >
        Go To Article {{ id }}
      </RouterLink>
      <button btn type="button" aria-label="增加文章编号" @click="id++">
        +
      </button>
    </div>
    <div mt-10 h-fit w="50%">
      <button btn type="button" @click="useUnocss = !useUnocss">
        {{ useUnocss ? 'UnoCSS → SCSS' : 'SCSS → UnoCSS' }}
      </button>
      <div bg="#272822" mt-3 rounded-1 p-2 color-white>
        <div v-if="useUnocss" overflow-hidden text-ellipsis text-nowrap>
          这一行文本刻意写得比容器宽，用来演示单行省略号——上面的按钮可以在 UnoCSS 原子类与 SCSS mixin 两种实现之间切换，效果是一样的。
        </div>
        <div v-else class="text-overflow">
          这一行文本刻意写得比容器宽，用来演示单行省略号——上面的按钮可以在 UnoCSS 原子类与 SCSS mixin 两种实现之间切换，效果是一样的。
        </div>
      </div>
      <div>
        <pre><code ref="example" :class="`language-${language}`">{{ code }}</code></pre>
      </div>
    </div>
  </div>
</template>

<style scoped lang="scss">
.text-overflow {
  @include text-overflow-ellipsis();
}
</style>
