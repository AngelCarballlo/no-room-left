extends Control

const Marks = preload("res://scripts/carriage.gd")

var current := 0
var future := false
var ink := Color("#b95d43")
var terminal := false
var origin := 0
var destination := 7
var station_names: Array = []

func refresh(index: int, peek: bool, color: Color, done: bool, first:=0, last:=7, short_names: Array=[]) -> void:
	current=index
	future=peek
	ink=color
	terminal=done
	origin=first
	destination=last
	station_names=short_names
	queue_redraw()

func _draw() -> void:
	var start := 9.0
	var end := size.x-9
	var y := 16.0
	var spacing := (end-start)/float(maxi(1,destination-origin))
	draw_line(Vector2(start,y),Vector2(end,y),Color("#fbefcf"),6.0,true)
	draw_line(Vector2(start,y),Vector2(end,y),ink.lightened(.42),2.5,true)
	draw_line(Vector2(start,y),Vector2(start+(current-origin)*spacing,y),ink,3.0,true)
	var font := ThemeDB.fallback_font
	for i in range(origin,destination+1):
		var x := start+spacing*(i-origin)
		var active := i==current
		var next := future and i==current+1
		var badge: Color = Marks.COLORS[i].darkened(.14)
		var named:=i<station_names.size()
		var radius:=10.0 if active or next else (8.0 if named else 5.1)
		draw_circle(Vector2(x,y),radius,Color("#fff9e6"),true,-1.0,true)
		draw_arc(Vector2(x,y),radius,0,TAU,30,badge,2.0 if active or next else 1.4,true)
		if active or next or named:
			var glyph: String=Marks.MARKS[i]
			var glyph_size:=12 if active or next else 10
			var label_width:=font.get_string_size(glyph,HORIZONTAL_ALIGNMENT_LEFT,-1,glyph_size).x
			draw_string(font,Vector2(x-label_width*.5,y+4.0),glyph,HORIZONTAL_ALIGNMENT_LEFT,-1,glyph_size,badge)
		elif i<current or terminal:
			draw_circle(Vector2(x,y),2.1,ink,true,-1.0,true)
		if named:
			var name_:String=station_names[i]
			var width:=font.get_string_size(name_,HORIZONTAL_ALIGNMENT_LEFT,-1,10).x
			draw_string(font,Vector2(x-width*.5,y+24),name_,HORIZONTAL_ALIGNMENT_LEFT,-1,10,Color("#202d29"))
