import {
  collection,
  deleteField,
  doc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  updateDoc,
  where,
  type DocumentData,
  type QueryDocumentSnapshot,
} from 'firebase/firestore';
import { auth, db } from './firebase';

export interface CardMigrationResult {
  needsMigration: boolean;
  migratedQuestion: string;
  migratedAnswer: string;
  fieldsToDelete: string[];
}

function convertTreeToMermaid(diagram: unknown): string | null {
  if (!diagram || typeof diagram !== 'object') return null;
  const d = diagram as Record<string, unknown>;

  // Check if it's already a Mermaid string
  if (typeof d.mermaid === 'string' && d.mermaid.trim()) {
    return d.mermaid.trim();
  }

  // Tree nodes format: { label: string, children: [...] } or { root: { label: string, children: [...] } }
  const rootNode = (d.root && typeof d.root === 'object' ? d.root : d) as Record<string, unknown>;
  const lines: string[] = ['flowchart TD'];
  let idCounter = 1;

  function traverse(node: Record<string, unknown>, parentId?: string) {
    const rawLabel = typeof node.label === 'string' ? node.label : typeof node.text === 'string' ? node.text : '';
    if (!rawLabel && !parentId) return;
    const currentId = `n${idCounter++}`;
    const safeLabel = (rawLabel || 'Node').replace(/"/g, "'");
    lines.push(`  ${currentId}["${safeLabel}"]`);
    if (parentId) {
      lines.push(`  ${parentId} --> ${currentId}`);
    }
    const children = Array.isArray(node.children) ? node.children : [];
    for (const child of children) {
      if (child && typeof child === 'object') {
        traverse(child as Record<string, unknown>, currentId);
      }
    }
  }

  try {
    traverse(rootNode);
    if (lines.length > 1) {
      return lines.join('\n');
    }
  } catch {
    // Conversion not feasible
  }

  return null;
}

export function evaluateCardMigration(data: Record<string, unknown>): CardMigrationResult {
  let q = typeof data.question === 'string' ? data.question : '';
  let a = typeof data.answer === 'string' ? data.answer : '';
  const fieldsToDelete: string[] = [];

  // 1. questionSmiles
  if ('questionSmiles' in data) {
    fieldsToDelete.push('questionSmiles');
    if (typeof data.questionSmiles === 'string' && data.questionSmiles.trim()) {
      const smiles = data.questionSmiles.trim();
      q = q ? `${q}\n\n\`\`\`smiles\n${smiles}\n\`\`\`` : `\`\`\`smiles\n${smiles}\n\`\`\``;
    }
  }

  // 2. questionLatex
  if ('questionLatex' in data) {
    fieldsToDelete.push('questionLatex');
    if (typeof data.questionLatex === 'string' && data.questionLatex.trim()) {
      const latex = data.questionLatex.trim();
      q = q ? `${q}\n\n$$${latex}$$` : `$$${latex}$$`;
    }
  }

  // 3. answerSmiles
  if ('answerSmiles' in data) {
    fieldsToDelete.push('answerSmiles');
    if (typeof data.answerSmiles === 'string' && data.answerSmiles.trim()) {
      const smiles = data.answerSmiles.trim();
      a = a ? `${a}\n\n\`\`\`smiles\n${smiles}\n\`\`\`` : `\`\`\`smiles\n${smiles}\n\`\`\``;
    }
  }

  // 4. answerLatex
  if ('answerLatex' in data) {
    fieldsToDelete.push('answerLatex');
    if (typeof data.answerLatex === 'string' && data.answerLatex.trim()) {
      const latex = data.answerLatex.trim();
      a = a ? `${a}\n\n$$${latex}$$` : `$$${latex}$$`;
    }
  }

  // 5. diagram
  if ('diagram' in data) {
    fieldsToDelete.push('diagram');
    if (data.diagram) {
      const mermaidCode = convertTreeToMermaid(data.diagram);
      if (mermaidCode) {
        const block = `\`\`\`mermaid\n${mermaidCode}\n\`\`\``;
        a = a ? `${a}\n\n${block}` : block;
      } else {
        console.warn('[Migration] Could not convert legacy diagram:', data.diagram);
      }
    }
  }

  // 6. content (legacy single-field fallback if question was empty)
  if ('content' in data) {
    fieldsToDelete.push('content');
    if (typeof data.content === 'string' && data.content.trim() && !q.trim()) {
      q = data.content.trim();
    }
  }

  return {
    needsMigration: fieldsToDelete.length > 0,
    migratedQuestion: q,
    migratedAnswer: a,
    fieldsToDelete,
  };
}

const MIGRATION_STORAGE_KEY_PREFIX = 'folio_markdown_migrated_v2_';

export async function runOneTimeCardsMigration(
  uid: string,
  folders: Array<{ id: string; decks: Array<{ id: string }> }>
): Promise<number> {
  if (typeof window !== 'undefined') {
    const mark = localStorage.getItem(`${MIGRATION_STORAGE_KEY_PREFIX}${uid}`);
    if (mark === 'completed') {
      return 0;
    }
  }

  if (!auth.currentUser || auth.currentUser.uid !== uid) {
    return 0;
  }

  let totalMigrated = 0;

  try {
    for (const folder of folders) {
      for (const deck of folder.decks) {
        if (!auth.currentUser || auth.currentUser.uid !== uid) {
          return totalMigrated;
        }
        const cardsPath = `users/${uid}/folders/${folder.id}/decks/${deck.id}/cards`;
        let snap;
        try {
          snap = await getDocs(
            query(collection(db, cardsPath), where('ownerId', '==', uid), limit(500))
          );
        } catch (error) {
          if (!auth.currentUser || auth.currentUser.uid !== uid) {
            return totalMigrated;
          }
          console.warn(`[Migration] Could not query cards at ${cardsPath}:`, error);
          continue;
        }

        for (const cardDoc of snap.docs as QueryDocumentSnapshot<DocumentData>[]) {
          const rawData = cardDoc.data();
          const { needsMigration, migratedQuestion, migratedAnswer, fieldsToDelete } =
            evaluateCardMigration(rawData);

          if (!needsMigration) continue;

          const updatePayload: Record<string, unknown> = {
            question: migratedQuestion,
            answer: migratedAnswer,
            updatedAt: serverTimestamp(),
          };

          for (const field of fieldsToDelete) {
            updatePayload[field] = deleteField();
          }

          try {
            await updateDoc(doc(db, `${cardsPath}/${cardDoc.id}`), updatePayload);
            totalMigrated += 1;
          } catch (err) {
            console.warn(`[Migration] Failed to migrate card ${cardDoc.id}:`, err);
          }
        }
      }
    }

    if (totalMigrated > 0) {
      console.log(`[Migration] Successfully migrated ${totalMigrated} cards to unified Markdown schema.`);
    }

    if (typeof window !== 'undefined') {
      localStorage.setItem(`${MIGRATION_STORAGE_KEY_PREFIX}${uid}`, 'completed');
    }
  } catch (globalErr) {
    console.warn('[Migration] Error during migration check:', globalErr);
  }

  return totalMigrated;
}
