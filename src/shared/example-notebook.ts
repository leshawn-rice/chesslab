// The playbook that shows what playbooks can do. The moves are common knowledge and the words are ours.

export const EXAMPLE_NAME = 'Example: Italian Game'

export const EXAMPLE_PGN = `[Event "?"]
[ChapterName "The first moves"]
[Orientation "white"]

{The Italian Game is one of the oldest openings. Both sides bring their pieces out quickly and fight for the center.}
1. e4 {Takes space in the center and makes way for the queen and the bishop.} 1... e5
2. Nf3 {[%cal Gf3e5] Attacks the pawn on e5.} 2... Nc6 {Protects the pawn.}
3. Bc4 {[%cal Rc4f7] This is the Italian Game. The bishop looks at f7, which only the king protects.} 3... Bc5
( 3... Nf6 {Black can also attack the pawn on e4 first.} 4. d3 {Protects it.} )
4. c3 {[%cal Gc3d4] Gets ready to play d4 later.} 4... Nf6 5. d3 {Protects e4. White can castle next.} 5... d6 6. O-O *

[Event "?"]
[ChapterName "A trap with a queen sacrifice"]
[Orientation "white"]

{Black pins the knight on f3, and White moves it anyway. This is known as Légal's mate.}
1. e4 e5 2. Nf3 d6 3. Bc4 Bg4 {[%cal Yg4d1] The knight on f3 seems stuck, because the queen is behind it.}
4. Nc3 g6 {Black needed to develop a piece here.}
5. Nxe5 {White gives up the queen.} 5... Bxd1
( 5... dxe5 {Safer for Black.} 6. Qxg4 {White has won a pawn.} )
6. Bxf7+ Ke7 7. Nd5# {[%csl Gf7,Gd5,Ge5] The king has nowhere to go. The bishop and both knights cover every free square around it.} 1-0
`
