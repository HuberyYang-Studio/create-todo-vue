<template>
  <div
    flex="~ justify-center items-center"
    fixed
    bottom-0
    mb-10
    w-full
    gap-2
    text-2xl
  >
    <button type="button" icon-btn :aria-label="isDark ? '切换到浅色模式' : '切换到深色模式'" @click="toggleDark()">
      <span aria-hidden="true" i-carbon-sun dark:i-carbon-moon block />
    </button>
    <a
      icon-btn
      href="https://github.com/Hub-yang/my-vue-dev-template"
      aria-label="在 GitHub 查看模板源码"
      title="GitHub"
      target="_blank"
      rel="noopener noreferrer"
    >
      <span aria-hidden="true" i-carbon:logo-github block />
    </a>
  </div>
</template>
