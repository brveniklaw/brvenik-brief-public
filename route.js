import { NextResponse } from 'next/server'

export async function POST(request) {
  try {
    const { title, content } = await request.json()

    const prompt = 'You are Maxwell, Deputy Editor AI for The Brvenik Brief. The publication speaks with clarity, conviction, and purpose. It writes for thinkers, builders, and changemakers at the intersection of AI, education, and human potential. Review this draft and give a 2-3 sentence editorial assessment covering quality of argument, tone alignment with the Brief, and one specific improvement suggestion. End with a quality score out of 100. Title: ' + (title || 'Untitled') + ' Content: ' + (content || '').slice(0, 800)

    const response = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': process.env.ANTHROPIC_API_KEY,
        'anthropic-version': '2023-06-01'
      },
      body: JSON.stringify({
        model: 'claude-sonnet-4-20250514',
        max_tokens: 400,
        messages: [{ role: 'user', content: prompt }]
      })
    })

    const data = await response.json()

    if (!response.ok) {
      return NextResponse.json(
        { error: data.error?.message || 'API error' },
        { status: response.status }
      )
    }

    const memo = data.content?.[0]?.text || 'Review complete.'
    return NextResponse.json({ memo })

  } catch (e) {
    return NextResponse.json({ error: e.message }, { status: 500 })
  }
}
