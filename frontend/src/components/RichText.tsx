/**
 * Markdown with formulas and highlighted code. Heavy, so it is only loaded
 * through `LazyRichText` when there is something to show.
 */
import { isValidElement, memo, useLayoutEffect, useRef } from 'react'
import ReactMarkdown, { type Components } from 'react-markdown'
import remarkGfm from 'remark-gfm'
import remarkMath from 'remark-math'
import rehypeHighlight from 'rehype-highlight'
import katex from 'katex'
import bash from 'highlight.js/lib/languages/bash'
import c from 'highlight.js/lib/languages/c'
import cpp from 'highlight.js/lib/languages/cpp'
import csharp from 'highlight.js/lib/languages/csharp'
import css from 'highlight.js/lib/languages/css'
import haskell from 'highlight.js/lib/languages/haskell'
import java from 'highlight.js/lib/languages/java'
import javascript from 'highlight.js/lib/languages/javascript'
import json from 'highlight.js/lib/languages/json'
import python from 'highlight.js/lib/languages/python'
import sql from 'highlight.js/lib/languages/sql'
import typescript from 'highlight.js/lib/languages/typescript'
import xml from 'highlight.js/lib/languages/xml'
import 'highlight.js/styles/github.css'
import 'katex/dist/katex.min.css'

// `xml` also covers HTML.
const languages = { bash, c, cpp, csharp, css, haskell, java, javascript, json, python, sql, typescript, xml }

/**
 * Raw HTML is never parsed. Images are left out on purpose: an external one would
 * tell another server the address of every student.
 */
const HIDDEN = ['img', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'blockquote', 'hr', 'input']
/** An option sits inside a button, where a link cannot. */
const HIDDEN_INLINE = [...HIDDEN, 'a']

/**
 * KaTeX draws into the page itself. An HTML string, as `rehype-katex` makes it,
 * carries `style` attributes that the Content Security Policy rejects.
 */
function Formula({ tex, display }: { tex: string; display: boolean }) {
  const ref = useRef<HTMLSpanElement>(null)
  useLayoutEffect(() => {
    const element = ref.current!
    try {
      // `trust` stays off; the limits keep a formula from freezing the page.
      katex.render(tex, element, { displayMode: display, maxSize: 20, maxExpand: 200 })
      element.classList.remove('text-danger')
    } catch {
      // Half typed or wrong: show what was written.
      element.textContent = tex
      element.classList.add('text-danger')
    }
  }, [tex, display])
  return <span ref={ref} className={display ? 'block' : undefined} />
}

/** `remark-math` marks formulas as code of the language `math`. */
const isMath = (className: unknown) => typeof className === 'string' && className.includes('language-math')

const components: Components = {
  a: ({ href, children }) => (
    <a href={href} target="_blank" rel="noopener noreferrer">
      {children}
    </a>
  ),
  code: ({ className, children }) =>
    isMath(className) ? (
      <Formula tex={String(children).trim()} display={!className!.includes('math-inline')} />
    ) : (
      <code className={className}>{children}</code>
    ),
  // A formula on its own line is not a code block.
  pre: ({ children }) =>
    isValidElement<{ className?: string }>(children) && isMath(children.props.className) ? (
      children
    ) : (
      // Long lines scroll, so the keyboard has to get there.
      <pre tabIndex={0}>{children}</pre>
    ),
}
const inlineComponents: Components = {
  ...components,
  p: ({ children }) => <span className="block">{children}</span>,
}

interface RichTextProps {
  text: string
  /** For places that may only hold phrasing content, such as a button. */
  inline?: boolean
}

function RichText({ text, inline = false }: RichTextProps) {
  const Wrapper = inline ? 'span' : 'div'
  return (
    <Wrapper className="rich-text block">
      <ReactMarkdown
        remarkPlugins={[remarkGfm, remarkMath]}
        rehypePlugins={[[rehypeHighlight, { languages, plainText: ['math'] }]]}
        disallowedElements={inline ? HIDDEN_INLINE : HIDDEN}
        unwrapDisallowed
        components={inline ? inlineComponents : components}
      >
        {text}
      </ReactMarkdown>
    </Wrapper>
  )
}

export default memo(RichText)
