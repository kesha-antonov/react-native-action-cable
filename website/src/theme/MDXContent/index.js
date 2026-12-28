import React from 'react'
import MDXContent from '@theme-original/MDXContent'
import Head from '@docusaurus/Head'
import { useDoc } from '@docusaurus/plugin-content-docs/client'
import ChatDemo from '@site/src/components/ChatDemo'
import PageData from '@site/src/components/PageData'

// The intro page is generated from README.md, which can't hold a React
// component, so the overview animation is placed here, above its first section.
export default function MDXContentWrapper(props) {
  // By the page and not by the address: the root is served without a trailing
  // slash, where the browser and the built page would disagree.
  const isIntro = useDoc().frontMatter.slug === '/'
  // A page generated with a head_title gets it as its <title>, while its h1
  // keeps the shorter frontmatter title.
  const headTitle = useDoc().frontMatter.head_title
  return (
    <>
      {headTitle && (
        <Head>
          <title>{headTitle}</title>
          <meta property="og:title" content={headTitle} />
        </Head>
      )}
      <PageData />
      {isIntro && <ChatDemo />}
      <MDXContent {...props} />
    </>
  )
}
