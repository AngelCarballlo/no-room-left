extends Control

const Route = preload("res://scripts/route.gd")
const Carriage = preload("res://scripts/carriage.gd")
const BoardingTicket = preload("res://scripts/boarding_ticket.gd")
const RailMap = preload("res://scripts/rail_map.gd")
const TrainScore = preload("res://scripts/train_score.gd")
const Dispatch = preload("res://scripts/dispatch.gd")
const Shift = preload("res://scripts/shift.gd")
const BOARD := Color("#192823")
const EDGE := Color("#33473e")
const PAPER := Color("#f1e8cd")
const BOARD_TEXT := Color("#f8f2de")
const BOARD_MUTED := Color("#c1cdbd")
const SIGNAL := Color("#e6bc62")
const FONT_SIGN := preload("res://assets/wayfinding/DejaVuSansCondensed-Bold.ttf")
const FONT_CODE := preload("res://assets/wayfinding/DejaVuSansMono-Bold.ttf")
const INK := Color("#202b24")
const MUTED := Color("#4c594d")
const GREEN := Color("#335743")
const EXPRESS_INK := Color("#694b79")
const RUST := Color("#a83f35")
const PALETTES := [Color("#f8ecd5"),Color("#eaf0e0"),Color("#e6f0ee")]
const SAVE_FILE := "user://metro.json"
const HISTORY_LIMIT := 16

var route := Route.new()
var classic: Route
var classic_history: Array[Dictionary] = []
var dispatch_marks := {}
var shift_marks := {}
var resume_service := 0
var resume_revision := ""
var resume_state: Dictionary={}
var resume_undo: Array=[]
var service_menu := false
var service_tab: Button
var dispatch_title: Label
var express_marks := {}
var express_selected := false
var express_toggle: Button
var express_text: Label
var express_badge: Label
var dispatch_layer: Panel
var dispatch_list: VBoxContainer
var dispatch_button: Button
var service_track: Label
var tickets: Label
var forecast_hint := ""
var forecast_cell := -2
var carriage: Node3D
var backdrop: ColorRect
var view: SubViewportContainer
var title_label: Label
var queue_caption: Label
var lower_shift := 0.0
var meta: Label
var status: Label
var hint: Label
var trip: Label
var ready_button: Button
var pending: HBoxContainer
var track: Control
var route_layer: Panel
var route_list: VBoxContainer
var route_button: Button
var peek_button: Button
var peek := false
var checks := {}
var records := {}
var modal_shade: ColorRect
var pause_layer: Panel
var undo: Button
var reduce_button: Button
var music_button: Button
var train_score: Node
var music_on := true
var play_score := true
var selected := -1
var selected_queue := -1
var reduced := false
var best := 0
var history: Array[Dictionary] = []
var busy := false
var grabbed := -1
var held_ticket := -1
var direct_board := false
var direct_start := Vector2.ZERO
var direct_moved := false
var boarding_token: Label
var second_seat_marker: MeshInstance3D
var second_seat_ink: StandardMaterial3D
var door_pointer := -2
var door_side := 0.0
var pointer := -2
var moved := false
var testing := false

func _ready() -> void:
	var flags:=OS.get_cmdline_user_args()
	testing = "--capture" in flags or "--scene-test" in flags
	play_score=DisplayServer.get_name().to_lower()!="headless" and (not testing or "--score-test" in flags)
	route.restart()
	if not testing:
		_load()
	if (not testing and resume_service>=0) or "--service-test" in flags:
		var first_service:=Shift.new()
		if first_service.configure(maxi(0,resume_service)):
			classic=route
			route=first_service
			if not testing:
				_restore_shift_session(first_service)
	_build_ui()
	_setup_adaptive_hud()
	train_score=TrainScore.new()
	train_score.name="TrainScore"
	add_child(train_score)
	carriage.setup(route.cells)
	selected_queue = 0 if route.waiting.size() else -1
	_refresh()

func _build_ui() -> void:
	backdrop = ColorRect.new()
	backdrop.set_anchors_preset(Control.PRESET_FULL_RECT)
	add_child(backdrop)
	backdrop.mouse_filter=Control.MOUSE_FILTER_IGNORE
	meta = _label(Vector2(17,48), Vector2(189,22), "",12,BOARD_MUTED)
	meta.add_theme_font_override("font",FONT_CODE)
	title_label = _label(Vector2(16,90),Vector2(357,40),"Cocheras",32,BOARD_TEXT)
	title_label.text_overrun_behavior=TextServer.OVERRUN_TRIM_CHAR
	route_button=_button("1",Vector2(284,45),Vector2(46,45),GREEN,BOARD_TEXT,17)
	route_button.tooltip_text="Cambiar de línea"
	route_button.accessibility_name="Seleccionar línea"
	route_button.pressed.connect(_open_lines)
	dispatch_button=_button("Turnos",Vector2(188,45),Vector2(91,45),BOARD,BOARD_TEXT,15)
	dispatch_button.tooltip_text="Abrir los turnos de despacho"
	dispatch_button.pressed.connect(_open_dispatch)
	var pause := _button("Ⅱ",Vector2(331,45),Vector2(47,45),BOARD,BOARD_TEXT,20)
	pause.tooltip_text = "Pausa y ajustes"
	pause.accessibility_name="Pausa y ajustes"
	pause.pressed.connect(func():
		if busy or route_layer.visible or dispatch_layer.visible: return
		_cancel_drag()
		pause_layer.show())
	track=RailMap.new()
	track.position=Vector2(17,129)
	track.size=Vector2(252,23)
	track.mouse_filter=Control.MOUSE_FILTER_IGNORE
	add_child(track)
	service_track=_label(Vector2(17,131),Vector2(220,20),"",13,BOARD_TEXT)
	tickets=_label(Vector2(269,125),Vector2(108,26),"",16,SIGNAL,true)
	tickets.add_theme_font_override("font",FONT_CODE)
	express_badge=_label(Vector2(212,128),Vector2(60,22),"",13,Color("#efc8fb"),true)
	service_track.hide()
	tickets.hide()
	express_badge.hide()
	trip=_label(Vector2(17,153),Vector2(202,31),"",13,BOARD_TEXT)
	peek_button=_button("Ver próxima ›",Vector2(220,146),Vector2(104,45),BOARD,BOARD_TEXT,13)
	peek_button.pressed.connect(func():
		if busy or route.finished or pause_layer.visible or route_layer.visible or dispatch_layer.visible: return
		peek=not peek
		_refresh())
	view=SubViewportContainer.new()
	view.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	view.stretch=true
	view.mouse_default_cursor_shape=Control.CURSOR_POINTING_HAND
	add_child(view)
	move_child(view,1)
	var sub := SubViewport.new()
	sub.transparent_bg = true
	sub.own_world_3d = true
	sub.msaa_3d = Viewport.MSAA_2X
	sub.render_target_update_mode=SubViewport.UPDATE_ALWAYS
	view.add_child(sub)
	carriage=Carriage.new()
	sub.add_child(carriage)
	view.gui_input.connect(_hit)
	queue_caption=_label(Vector2(17,651),Vector2(120,21),"ANDÉN",11,BOARD_MUTED)
	queue_caption.add_theme_font_override("font",FONT_CODE)
	pending=HBoxContainer.new()
	pending.position=Vector2(17,674)
	pending.size=Vector2(355,44)
	pending.add_theme_constant_override("separation",7)
	add_child(pending)
	status=_label(Vector2(17,727),Vector2(358,28),"",21,BOARD_TEXT)
	hint=_label(Vector2(17,753),Vector2(358,21),"",12,BOARD_MUTED)
	hint.text_overrun_behavior=TextServer.OVERRUN_TRIM_ELLIPSIS
	ready_button=_button("Cerrar puertas",Vector2(16,778),Vector2(357,44),SIGNAL,INK,16)
	ready_button.pressed.connect(_depart)
	undo=_button("↶",Vector2(329,146),Vector2(48,45),BOARD,BOARD_TEXT,20)
	undo.tooltip_text="Deshacer la última jugada"
	undo.accessibility_name="Deshacer"
	undo.pressed.connect(_undo)
	modal_shade=_plate(Rect2(0,0,390,844),Color(0.06,0.10,0.08,.67))
	modal_shade.set_anchors_and_offsets_preset(Control.PRESET_FULL_RECT)
	modal_shade.mouse_filter=Control.MOUSE_FILTER_STOP
	modal_shade.gui_input.connect(func(event: InputEvent):
		if (event is InputEventMouseButton and event.pressed and event.button_index==MOUSE_BUTTON_LEFT) or (event is InputEventScreenTouch and event.pressed):
			_close_sheets())
	modal_shade.hide()
	pause_layer=Panel.new()
	pause_layer.position=Vector2(18,239)
	pause_layer.size=Vector2(354,326)
	pause_layer.add_theme_stylebox_override("panel",_style(PAPER,Color.TRANSPARENT,2))
	add_child(pause_layer)
	_label(Vector2(21,27),Vector2(286,45),"Pausa",32,INK,false,pause_layer)
	var resume:=_button("Continuar",Vector2(20,86),Vector2(314,45),GREEN,Color("#fff9e9"),16,pause_layer)
	resume.pressed.connect(func(): pause_layer.visible=false)
	reduce_button=_button("Reducir movimiento",Vector2(20,143),Vector2(314,45),Color("#efe7cb"),INK,15,pause_layer)
	reduce_button.pressed.connect(func():
		reduced=not reduced
		_refresh()
		_save())
	music_button=_button("Música",Vector2(20,200),Vector2(314,45),Color("#efe7cb"),INK,15,pause_layer)
	music_button.pressed.connect(func():
		music_on=not music_on
		_refresh()
		_save())
	var restart_button:=_button("Empezar otra ronda",Vector2(20,257),Vector2(314,45),Color("#efe7cb"),INK,15,pause_layer)
	restart_button.pressed.connect(_replay)
	pause_layer.hide()
	pause_layer.visibility_changed.connect(_refresh_shade)
	route_layer=Panel.new()
	route_layer.position=Vector2(18,218)
	route_layer.size=Vector2(354,385)
	route_layer.add_theme_stylebox_override("panel",_style(PAPER,Color.TRANSPARENT,2))
	add_child(route_layer)
	_label(Vector2(21,21),Vector2(280,40),"Líneas",28,INK,false,route_layer)
	route_list=VBoxContainer.new()
	route_list.position=Vector2(20,77)
	route_list.size=Vector2(314,235)
	route_list.add_theme_constant_override("separation",10)
	route_layer.add_child(route_list)
	var back:=_button("Volver al vagón",Vector2(20,320),Vector2(314,45),GREEN,Color("#fff9e9"),15,route_layer)
	back.pressed.connect(func(): route_layer.hide())
	route_layer.hide()
	route_layer.visibility_changed.connect(_refresh_shade)

	_build_dispatch_menu()

func _setup_adaptive_hud() -> void:
	for child in get_children():
		if child is Control and child!=backdrop and child!=view and child!=modal_shade:
			child.set_meta("hud_origin",child.position)
	resized.connect(_fit_adaptive_hud)
	_fit_adaptive_hud()

func _fit_adaptive_hud() -> void:
	var visible_extra:=size-Vector2(390,844)
	var avoid_top:=0.0
	var avoid_bottom:=0.0
	if OS.has_feature("mobile") and get_window().size.y>0:
		var safe:=DisplayServer.get_display_safe_area()
		if safe.has_area():
			var ratio:=size.y/float(get_window().size.y)
			avoid_top=maxf(0,float(safe.position.y)*ratio-45)
			avoid_bottom=maxf(0,float(get_window().size.y-safe.end.y)*ratio-22)
	lower_shift=visible_extra.y-avoid_bottom
	for child in get_children():
		if not child.has_meta("hud_origin"):
			continue
		var point: Vector2=child.get_meta("hud_origin")
		point.x+=visible_extra.x*.5
		if child==pause_layer or child==route_layer or child==dispatch_layer:
			point.y+=visible_extra.y*.5
		elif child==status:
			point.y=(727 if queue_caption.visible else 680)+lower_shift
		elif child==hint:
			point.y=(753 if queue_caption.visible else 712)+lower_shift
		elif point.y>=646:
			point.y+=lower_shift
		else:
			point.y+=avoid_top
		child.position=point

func _build_dispatch_menu() -> void:
	dispatch_layer=Panel.new()
	dispatch_layer.position=Vector2(22,166)
	dispatch_layer.size=Vector2(346,522)
	dispatch_layer.add_theme_stylebox_override("panel",_style(PAPER,Color.TRANSPARENT,2))
	add_child(dispatch_layer)
	dispatch_title=_label(Vector2(20,12),Vector2(302,43),"Cuadro de servicio",25,INK,false,dispatch_layer)
	service_tab=_button("Servicios",Vector2(20,60),Vector2(154,44),GREEN,BOARD_TEXT,14,dispatch_layer)
	service_tab.pressed.connect(func():
		service_menu=not service_menu
		_refresh_dispatch_menu())
	express_toggle=_button("Exprés",Vector2(181,60),Vector2(144,44),Color("#e9dfea"),EXPRESS_INK,14,dispatch_layer)
	express_toggle.toggle_mode=true
	express_toggle.toggled.connect(func(enabled: bool):
		express_selected=enabled
		_refresh_dispatch_menu())
	express_text=_label(Vector2(21,105),Vector2(303,26),"",12,MUTED,false,dispatch_layer)
	dispatch_list=VBoxContainer.new()
	dispatch_list.position=Vector2(20,137)
	dispatch_list.size=Vector2(306,314)
	dispatch_list.add_theme_constant_override("separation",7)
	dispatch_layer.add_child(dispatch_list)
	var close:=_button("Cancelar",Vector2(20,462),Vector2(146,41),Color("#eee9d9"),INK,14,dispatch_layer)
	close.pressed.connect(func(): dispatch_layer.hide())
	var regular:=_button("Modo clásico",Vector2(180,462),Vector2(146,41),Color("#394e54"),Color("#fff9e9"),14,dispatch_layer)
	regular.pressed.connect(func():
		dispatch_layer.hide()
		_leave_dispatch())
	dispatch_layer.hide()
	dispatch_layer.visibility_changed.connect(_refresh_shade)

func _refresh_shade() -> void:
	modal_shade.visible=pause_layer.visible or route_layer.visible or dispatch_layer.visible

func _close_sheets() -> void:
	pause_layer.hide()
	route_layer.hide()
	dispatch_layer.hide()

func _unhandled_key_input(event: InputEvent) -> void:
	if event.is_action_pressed("ui_cancel") and modal_shade.visible:
		_close_sheets()
		get_viewport().set_input_as_handled()

func _open_dispatch() -> void:
	if busy or pause_layer.visible: return
	_cancel_drag()
	route_layer.hide()
	service_menu=route is Shift
	express_selected=route is Dispatch and route.express
	_refresh_dispatch_menu()
	dispatch_layer.show()

func _refresh_dispatch_menu() -> void:
	dispatch_title.text="Servicios" if service_menu else "Turnos de despacho"
	service_tab.text="Ver despacho" if service_menu else "Ver servicios"
	express_toggle.visible=not service_menu
	express_toggle.set_pressed_no_signal(express_selected)
	express_toggle.text="✓ Exprés" if express_selected else "Exprés"
	_decoration(express_toggle,EXPRESS_INK if express_selected else Color("#e9dfea"),Color("#fff9e9") if express_selected else EXPRESS_INK,14)
	express_text.text="+1 viajero. En la última parada, salida corta." if express_selected else "Dos paradas. Todos suben. Pocos cambios."
	var marks:=express_marks if express_selected else dispatch_marks
	for child: Node in dispatch_list.get_children():
		dispatch_list.remove_child(child)
		child.queue_free()
	if service_menu:
		express_text.text=""
		for id in range(Shift.SERVICES.size()):
			var service: Array=Shift.SERVICES[id]
			var label := "%02d   %s" % [id+1,service[0]]
			if shift_marks.has(str(id)):
				label+="  ✓" if int(shift_marks[str(id)])<=int(Shift.BEST_MOVES[id]) else "  ·  Llegada"
			var row := Button.new()
			row.text=label
			row.alignment=HORIZONTAL_ALIGNMENT_LEFT
			row.custom_minimum_size=Vector2(304,49)
			_decoration(row,Color("#dce8df") if shift_marks.has(str(id)) else Color("#e8e9da"),INK,14)
			row.pressed.connect(_choose_shift.bind(id))
			dispatch_list.add_child(row)
		return
	for id in range(Dispatch.JOBS.size()):
		var job: Array=Dispatch.JOBS[id]
		var item:=Button.new()
		var done: bool=marks.has(str(id))
		var briefing: String=("Llegada a ≤%d pasos" % Dispatch.EXPRESS_LIMITS[id]) if express_selected else Route.LINES[job[1]]["stops"][job[2]]
		item.text="%s   %s
       %d %s · %s" % ["✓" if done else str(id+1),job[0],job[3],"cambio" if job[3]==1 else "cambios","Completado" if done else briefing]
		item.alignment=HORIZONTAL_ALIGNMENT_LEFT
		item.custom_minimum_size=Vector2(304,44)
		_decoration(item,Color("#dce8df") if done else (Color("#eee6ef") if express_selected else Color("#e8e9da")),INK,13)
		item.pressed.connect(_choose_dispatch.bind(id))
		dispatch_list.add_child(item)

func _choose_shift(id: int) -> void:
	var turn:=Shift.new()
	if turn.configure(id):
		_start_service(turn)

func _choose_dispatch(id: int) -> void:
	var turn:=Dispatch.new()
	if not turn.configure(id,express_selected): return
	_start_service(turn)

func _start_service(turn: Dispatch) -> void:
	_cancel_drag()
	dispatch_layer.hide()
	if not (route is Dispatch):
		classic=route
		classic_history=history
	route=turn
	_reset_board_view()
	_save()

func _leave_dispatch() -> void:
	if not (route is Dispatch):
		return
	_cancel_drag()
	route=classic
	history=classic_history
	classic=null
	classic_history=[]
	selected=-1
	selected_queue=0 if route.waiting.size() else -1
	peek=false
	carriage.setup(route.cells)
	_refresh()
	_save()

func _reset_board_view() -> void:
	history=[]
	selected=-1
	selected_queue=0 if route.waiting.size() else -1
	peek=false
	carriage.setup(route.cells)
	_refresh()

func _open_lines() -> void:
	if busy or pause_layer.visible: return
	_cancel_drag()
	dispatch_layer.hide()
	for child: Node in route_list.get_children():
		route_list.remove_child(child)
		child.queue_free()
	for id: String in Route.ROUTE_ORDER:
		var line: Dictionary = Route.LINES[id]
		var stats: Dictionary = records.get(id,{})
		var points:=int(stats.get("score",0))
		var note:= "  ·  %d pts" % points if points>0 else ""
		var b:=Button.new()
		b.text="%s   %s%s
       %s" % [line["badge"],line["name"],note,line["tag"]]
		b.alignment=HORIZONTAL_ALIGNMENT_LEFT
		b.custom_minimum_size=Vector2(305,71)
		_decoration(b,Color(line["color"]).lightened(.65),INK,13)
		b.pressed.connect(_choose_line.bind(id))
		route_list.add_child(b)
	route_layer.show()

func _choose_line(id: String) -> void:
	if not Route.LINES.has(id): return
	route_layer.hide()
	_leave_dispatch()
	if id==route.line_id: return
	checks[route.line_id]=route.snapshot()
	if not checks.has(id) or not route.restore(checks[id]):
		route.start_route(id)
	best=int(records.get(id,{}).get("score",0))
	history=[]
	selected=-1
	selected_queue=0 if route.waiting.size() else -1
	peek=false
	carriage.setup(route.cells)
	_refresh()
	_save()

func _refresh(message: String = "") -> void:
	var stop: int = route.stop
	var service:=route is Dispatch
	var turn:=route as Dispatch
	var scheme := Carriage.variant(stop)
	backdrop.color=PALETTES[scheme]
	carriage.weather(stop,reduced)
	train_score.update_score(scheme,Route.ROUTE_ORDER.find(route.line_id),play_score and music_on)
	var line: Dictionary=route.spec()
	var name_: String=line["stops"][stop]
	var lcol:=Color(line["color"])
	meta.text="%s %02d   %d/%d" % ["Exprés" if turn.express else ("Servicio" if route is Shift else "Turno"),turn.job_id+1,stop-turn.first()+1,_service_end(turn)-turn.first()+1] if service else "Línea %s  /  %s" % [line["badge"],"Terminal" if route.finished else "%d de 8" % (stop+1)]
	dispatch_button.text="Turnos"
	route_button.text="L%s" % line["badge"]
	_decoration(route_button,lcol,Color("#fff9e9"),17)
	title_label.text=name_
	title_label.add_theme_font_size_override("font_size",29 if title_label.text.length()>14 else 34)
	var last_stop:=_service_end(turn) if service else 7
	var can_peek: bool=stop<last_stop
	var at:=stop+1 if peek and can_peek else stop
	var actual_blocked:int=route.blocked()
	var paths: Dictionary=route.preview(at)
	var blocked:=0
	for k: int in paths:
		if paths[k].is_empty(): blocked+=1
	var allowed: Array=route.allowed_doors(at)
	var platform: String="↔  Ambos lados" if allowed.size()==4 else ("→  Andén derecho" if allowed.has(5) else "←  Andén izquierdo")
	trip.text=platform
	if peek:
		trip.text="PRÓX.  " + platform
	trip.add_theme_color_override("font_color",Color("#784710") if peek else INK)
	var show_route_map:=not service or route is Shift
	var first_stop:int=turn.first() if service else 0
	track.size.x=178 if route is Shift else 252
	trip.position.y=174 if route is Shift else 153
	track.refresh(stop,peek,lcol,route.finished,first_stop,last_stop,line["short"] if route is Shift else [])
	track.accessibility_name="Recorrido: " + ", ".join(line["stops"].slice(first_stop,last_stop+1))
	track.visible=show_route_map
	service_track.visible=service and not show_route_map
	tickets.visible=service
	express_badge.visible=service and turn.express
	if service and turn.express:
		express_badge.text="≤%d: %d/%d" % [turn.express_limit(),turn.connecting_passengers() if turn.finished else turn.connection_ready_count(),turn.connecting_passengers()]
	if service:
		service_track.size.x=158 if turn.express else 231
		var last: int=_service_end(turn)
		service_track.text="%s → %s" % [line["short"][turn.first()],line["short"][last]]
		tickets.text="✓" if turn.finished else "◆ %d/%d" % [turn.remaining(),turn.job()[3]]
		if turn is Shift and not turn.finished:
			tickets.text=_changes_text(turn.remaining())
		tickets.tooltip_text="Cambios restantes"
		tickets.add_theme_color_override("font_color",GREEN if turn.finished else (RUST if turn.remaining()==0 else INK))
	peek_button.text="‹ Actual" if peek else "Ver próxima ›"
	_decoration(peek_button,SIGNAL if peek else BOARD,INK if peek else BOARD_TEXT,13)
	peek_button.visible=can_peek and not route.finished
	undo.visible=not history.is_empty() and not route.finished
	undo.tooltip_text="Deshacer (también vuelve a la parada anterior)" if service else "Deshacer la última jugada"
	for child: Node in pending.get_children():
		pending.remove_child(child)
		child.queue_free()
	var show_queue: bool=not service or turn.phase()=="load"
	var queue_size:=route.waiting.size() if show_queue else 0
	queue_caption.text="ANDÉN  /  %02d" % queue_size
	queue_caption.visible=queue_size>0
	# When the platform is empty the status also uses the space reserved for paper tickets.
	status.position.y=(727 if queue_size>0 else 680)+lower_shift
	hint.position.y=(753 if queue_size>0 else 712)+lower_shift
	var previous_in_party:=false
	for i in range(queue_size):
		var together:=_is_paired(i)
		if together and previous_in_party:
			previous_in_party=false
			continue
		previous_in_party=together
		var dest: int=route.waiting[i]
		var b := BoardingTicket.new()
		b.tooltip_text="Viaja hasta %s" % line["stops"][dest]
		b.size_flags_horizontal=Control.SIZE_EXPAND_FILL
		var sel: bool = i==selected_queue and selected<0
		_decoration(b,Carriage.COLORS[dest].lightened(.58),INK,13)
		b.configure(Carriage.MARKS[dest],line["short"][dest],Carriage.COLORS[dest].lightened(.57 if sel else .74),sel,2 if together else 1)
		b.set_meta("queue_index",i)
		b.pressed.connect(_choose_waiting.bind(i))
		pending.add_child(b)
	carriage.highlight(route.cells,-1 if service and turn.remaining()==0 else selected,show_queue and selected_queue>=0 and selected<0,at,_boarding_guidance())
	carriage.show_waiters(route.waiting if show_queue else [],selected_queue,route.allowed_doors(stop))
	carriage.show_flow(paths,route.blocking_cells(at),allowed,peek)
	if service and turn.express:
		carriage.show_long_paths(turn.connection_late_cells(at,[],true))
	reduce_button.text="Movimiento reducido: %s" % ("Sí" if reduced else "No")
	music_button.text="Sonido: %s" % ("Sí" if music_on else "No")
	if service:
		_refresh_dispatch(turn,actual_blocked,blocked,at,message)
		ready_button.visible=not ready_button.disabled
		var via_door: bool=route is Shift and not ready_button.disabled and not route.finished and turn.phase()!="load"
		carriage.guide_doors(route.allowed_doors(stop) if via_door else [])
		return
	carriage.guide_doors([])
	ready_button.disabled=actual_blocked>0 and not route.finished
	ready_button.visible=not ready_button.disabled
	ready_button.text="Salida bloqueada" if actual_blocked else "Cerrar puertas  ›"
	if route.finished:
		status.text=["Fin de línea","Trayecto cumplido","Vagón completo","Línea dominada"][route.medal()]
		hint.text="%d/%d llegaron  ·  %s  ·  Récord %d" % [route.delivered,route.total_passengers(),_changes_text(route.moves),best]
		ready_button.text="Repetir línea"
	elif not message.is_empty():
		status.text=message
		hint.text="Mueve a quien bloquea el pasillo."
	elif peek:
		_show_forecast(line,at,blocked)
	elif actual_blocked>0:
		_show_obstruction(actual_blocked)
	elif selected>=0:
		status.text="Elige un hueco libre"
		hint.text="Arrastra o toca el asiento de destino."
	elif not route.waiting.is_empty():
		_show_boarding()
	else:
		status.text="Todo listo"
		hint.text="%d bajan antes de salir" % paths.size() if not paths.is_empty() else ""

func _changes_text(count: int) -> String:
	return "%d %s" % [count,"cambio" if count==1 else "cambios"]

func _service_end(turn: Dispatch) -> int:
	return turn.final_stop() if turn is Shift else turn.first()+1

func _refresh_dispatch(turn: Dispatch, actual_blocked: int, shown_blocked: int, at: int, message: String) -> void:
	var phase:=turn.phase()
	var late:=turn.connection_late_count() if turn.express and turn.stop>turn.first() else 0
	ready_button.disabled=phase=="load" or actual_blocked>0 or late>0
	match phase:
		"done":
			if turn is Shift:
				status.text="Servicio impecable" if turn.outlook()["badge"]==2 else "Servicio completado"
			else:
				status.text="Enlace a tiempo" if turn.express else "Turno resuelto"
			hint.text="%d llegaron  ·  %s" % [turn.delivered,_changes_text(turn.moves)]
			ready_button.text="Siguiente servicio  ›" if turn is Shift and turn.job_id+1<Shift.SERVICES.size() else "Elegir otro turno"
			ready_button.disabled=false
			return
		"unload":
			ready_button.text="Salida bloqueada" if actual_blocked>0 or late>0 else "Abrir puertas  ›"
			var people:=turn.cells.count(turn.stop)
			status.text="Deja bajar a %d" % people if turn is Shift and turn.job_id==0 else "Bajan %d" % people
			hint.text=""
			if actual_blocked>0:
				_show_obstruction(actual_blocked)
			elif late>0:
				status.text="Enlace demasiado lejos"
				hint.text="%d deben salir en ≤%d pasos." % [late,turn.express_limit()]
		"load":
			ready_button.text="Embarcando"
			_show_boarding()
		"advance":
			ready_button.text="Cierra y sal  ›" if turn is Shift else "Siguiente parada  ›"
			status.text="Todos a bordo"
			hint.text=""
			if turn is Shift and turn.stop<turn.final_stop():
				var next_stop: String=turn.spec()["short"][turn.stop+1]
				var trapped: int=turn.blocked_on(turn.stop+1)
				if trapped>0:
					hint.text="%s: %d sin salida. Revisa antes de salir." % [next_stop,trapped]
				elif turn.job_id==0:
					hint.text="El tren sigue a "+next_stop+"."
	if phase!="advance" and turn.remaining()==0 and not history.is_empty() and (actual_blocked>0 or late>0):
		hint.text="Deshaz ↶ para recuperar un cambio."
	if not message.is_empty():
		status.text=message
	elif peek:
		_show_forecast(turn.spec(),at,shown_blocked)
	if not forecast_hint.is_empty():
		hint.text=forecast_hint

func _is_paired(index: int) -> bool:
	return route is Shift and route.has_method("is_paired") and route.is_paired(index)

func _boarding_guidance() -> Dictionary:
	if not (route is Shift) or route.job_id!=0 or route.phase()!="load" or selected>=0 or selected_queue<0:
		return {}
	var guidance: Dictionary={}
	var before: int=route.blocked_on(route.stop+1) if route.stop<route.final_stop() else 0
	for i in range(route.cells.size()):
		var forecast: Vector2i=route.forecast_board(selected_queue,i)
		if forecast.x>=0:
			guidance[i]=-1 if forecast.y>before else 1
	return guidance

func _show_boarding() -> void:
	if route is Shift and route.job_id==0 and selected_queue>=0 and selected_queue<route.waiting.size():
		status.text="Sube: "+str(route.spec()["short"][route.waiting[selected_queue]])
		hint.text="Triángulo naranja: atasco en la próxima salida." if _boarding_guidance().values().has(-1) else "Toca un asiento o arrastra al viajero."
		return
	status.text="Elige dos plazas juntas" if _is_paired(selected_queue) else "Elige un asiento"
	if route is Shift:
		hint.text="Arrastra un viajero o toca su asiento."
	else:
		hint.text="Toca otro billete para cambiar de viajero." if route.waiting.size()>1 else ""

func _show_forecast(line: Dictionary, at: int, blocked: int) -> void:
	status.text="Próxima: %s" % line["short"][at]
	hint.text=("%d sin salida" % blocked) if blocked else "Salida libre con los viajeros actuales."

func _show_obstruction(blocked: int) -> void:
	status.text="Despeja el pasillo"
	hint.text="%d sin salida. Mueve a quien lleva el aro ocre." % blocked

func backlog_color() -> Color:
	return backdrop.color.darkened(.025)

func _try_door(event: InputEvent) -> bool:
	if event is InputEventScreenDrag:
		return door_pointer!=-2
	var id := -2
	if event is InputEventScreenTouch:
		id=event.index
	elif event is InputEventMouseButton and event.button_index==MOUSE_BUTTON_LEFT and event.device!=InputEvent.DEVICE_ID_EMULATION:
		id=-1
	else:
		return false
	if door_pointer!=-2:
		if id!=door_pointer or event.pressed:
			return true
		var activate: bool=not event.is_canceled() and carriage.action_gate_at(event.position)==door_side
		door_pointer=-2
		door_side=0.0
		if activate:
			_depart()
		return true
	if event.pressed and pointer==-2 and not ready_button.disabled and not event.is_canceled():
		var side: float=carriage.action_gate_at(event.position)
		if side!=0.0:
			door_pointer=id
			door_side=side
			return true
	return false

# Route the captured stream before GUI dispatch: a paper ticket and a 3D seat
# are different Controls and must still participate in the same gesture.
func _input(event: InputEvent) -> void:
	if not is_instance_valid(view): return
	var id: int
	var point: Vector2
	var begins:=false
	var ends:=false
	var cancelled:=false
	if event is InputEventScreenTouch:
		id=event.index
		point=event.position
		begins=event.pressed and not event.canceled
		ends=not event.pressed or event.canceled
		cancelled=event.canceled
	elif event is InputEventScreenDrag:
		id=event.index
		point=event.position
	elif event is InputEventMouseButton and event.button_index==MOUSE_BUTTON_LEFT:
		id=-1
		point=event.position
		begins=event.pressed
		ends=not event.pressed
	elif event is InputEventMouseMotion:
		id=-1
		point=event.position
	else:
		return
	var local:=view.get_global_transform_with_canvas().affine_inverse()*point
	if direct_board:
		get_viewport().set_input_as_handled()
		if id!=pointer or event.device==InputEvent.DEVICE_ID_EMULATION: return
		if cancelled: _cancel_drag()
		elif ends: _finish_direct_board(local)
		elif not begins: _move_direct_board(local)
		return
	if not begins or pointer!=-2 or busy or route.finished or modal_shade.visible:
		return
	var index:=-1
	for ticket: Control in pending.get_children():
		var ticket_point:=ticket.get_global_transform_with_canvas().affine_inverse()*point
		if Rect2(Vector2.ZERO,ticket.size).has_point(ticket_point):
			index=int(ticket.get_meta("queue_index",-1))
			break
	if index<0:
		index=carriage.waiting_at(local)
	if index<0: return
	get_viewport().set_input_as_handled()
	if event.device!=InputEvent.DEVICE_ID_EMULATION:
		_start_direct_board(index,id,local)

func _start_direct_board(index: int, id: int, point: Vector2) -> void:
	_choose_waiting(index)
	held_ticket=selected_queue
	pointer=id
	direct_board=true
	direct_start=point
	direct_moved=false

func _move_direct_board(point: Vector2) -> void:
	direct_moved=direct_moved or point.distance_squared_to(direct_start)>64
	if not direct_moved: return
	if boarding_token==null:
		boarding_token=_label(Vector2.ZERO,Vector2(42,32),"",19,INK,true)
		boarding_token.mouse_filter=Control.MOUSE_FILTER_IGNORE
		move_child(boarding_token,modal_shade.get_index())
	var dest: int=route.waiting[held_ticket]
	boarding_token.text=Carriage.MARKS[dest]
	boarding_token.position=point-Vector2(21,51)
	boarding_token.show()
	_aim_drag(point)

func _finish_direct_board(point: Vector2) -> void:
	if not direct_moved:
		_cancel_drag()
		return
	_drop(point,pointer)

func _hit(event: InputEvent) -> void:
	if busy or pause_layer.visible or route_layer.visible or dispatch_layer.visible or route.finished:
		return
	if _try_door(event):
		view.accept_event()
		return
	if event is InputEventScreenTouch:
		if event.canceled:
			if pointer==event.index:
				_cancel_drag()
		elif event.pressed:
			_grab(event.position,event.index)
		else:
			_drop(event.position,event.index)
		view.accept_event()
	elif event is InputEventScreenDrag and event.index==pointer:
		_aim_drag(event.position)
		view.accept_event()
	elif event is InputEventMouseButton and event.button_index==MOUSE_BUTTON_LEFT and event.device!=InputEvent.DEVICE_ID_EMULATION:
		if event.pressed:
			_grab(event.position,-1)
		else:
			_drop(event.position,-1)
		view.accept_event()
	elif event is InputEventMouseMotion and pointer==-1:
		_aim_drag(event.position)
		view.accept_event()

func _grab(at: Vector2, id: int) -> void:
	if pointer!=-2:
		return
	var waiting: int=carriage.waiting_at(at)
	if waiting>=0:
		_choose_waiting(waiting)
		return
	var index: int=carriage.hit(at)
	if index<0:
		return
	if route is Shift and route.phase()=="load" and route.cells[index]<0 and selected_queue>=0:
		pointer=id
		held_ticket=selected_queue
		_preview_boarding(index)
		return
	if route.cells[index]>=0 and (not (route is Dispatch) or route.remaining()>0):
		pointer=id
		grabbed=index
	_tap(index)

func _aim_drag(at: Vector2) -> void:
	var dest: int=carriage.hit(at)
	moved=moved or (dest>=0 and dest!=grabbed)
	var free:=dest if dest>=0 and route.cells[dest]<0 else -1
	if held_ticket>=0:
		if route is Shift:
			_preview_boarding(free)
		else:
			carriage.preview_drop(free)
		return
	if not (route is Dispatch):
		carriage.preview_drop(free)
		return
	if free==forecast_cell:
		return
	forecast_cell=free
	var turn := route as Dispatch
	var consequence:=turn.forecast(grabbed,free)
	if consequence.x<0:
		forecast_hint="" if turn.remaining()>0 else "Sin cambios. Deshaz la última jugada o reinicia."
		carriage.preview_drop(-1)
		_refresh()
	else:
		var now:=turn.blocked_on(turn.stop)
		var next:=turn.blocked_on(turn.stop+1) if consequence.y>=0 else 0
		var tilt:=0
		if (turn.remaining()==1 and (consequence.x>0 or consequence.y>0)) or consequence.x>now or consequence.y>next: tilt=-1
		elif consequence.x<now or (consequence.y>=0 and consequence.y<next): tilt=1
		if turn.express:
			var ready:=turn.forecast_connection(grabbed,free)
			if ready<turn.connection_ready_count(): tilt=-1
			elif ready>turn.connection_ready_count() and tilt==0: tilt=1
			forecast_hint="Al soltar: %d/%d a ≤%d pasos · %d bloqueados ahora" % [ready,turn.connecting_passengers(),turn.express_limit(),consequence.x]
		else:
			forecast_hint=("Si sueltas: %d bloqueados ahora · %d después" % [consequence.x,consequence.y]
				if consequence.y>=0 else "Si sueltas: %d bloqueados" % consequence.x)
		hint.text=forecast_hint
		carriage.preview_drop(free,tilt)

func _show_second_seat(index: int, bad: bool = false) -> void:
	if index<0:
		if second_seat_marker!=null:
			second_seat_marker.hide()
		return
	if second_seat_marker==null:
		second_seat_marker=MeshInstance3D.new()
		var puck := CylinderMesh.new()
		puck.top_radius=.23
		puck.bottom_radius=.23
		puck.height=.065
		puck.radial_segments=24
		second_seat_marker.mesh=puck
		second_seat_ink=StandardMaterial3D.new()
		second_seat_ink.shading_mode=BaseMaterial3D.SHADING_MODE_UNSHADED
		second_seat_marker.material_override=second_seat_ink
		carriage.add_child(second_seat_marker)
	second_seat_ink.albedo_color=Color("#c85240") if bad else Color("#246d4e")
	second_seat_marker.position=carriage.spot(index)+Vector3(0,.068,0)
	second_seat_marker.show()

func _preview_boarding(index: int) -> void:
	if index==forecast_cell:
		return
	forecast_cell=index
	var result: Vector2i=route.forecast_board(held_ticket,index)
	var paired:=_is_paired(held_ticket)
	var partner: int=route.pair_partner(held_ticket,index) if paired else -1
	if result.x<0:
		carriage.show_future_paths({})
		forecast_hint="Necesitan 2 plazas juntas." if paired and index>=0 else ""
		_show_second_seat(-1)
		carriage.preview_drop(index if paired else -1,-1)
		_show_boarding()
		if not forecast_hint.is_empty():
			hint.text=forecast_hint
		return
	var worse: bool=result.y>route.blocked_on(route.stop+1) if result.y>=0 else false
	var upcoming: String=route.spec()["short"][route.stop+1] if result.y>=0 else ""
	forecast_hint=("Si sueltas: %s · %d sin salida" % [upcoming,result.y]) if result.y>0 else (("Si sueltas: salida libre en %s" % upcoming) if result.y==0 else "Suelta para ocupar este asiento.")
	hint.text=forecast_hint
	carriage.preview_drop(index,-1 if worse else 1)
	_show_second_seat(partner,worse)
	if route is Shift:
		carriage.show_future_paths(route.forecast_exit_paths(held_ticket,index))

func _drop(at: Vector2, id: int) -> void:
	if pointer!=id:
		return
	var source:=grabbed
	var dest: int=carriage.hit(at)
	if held_ticket>=0:
		var ticket:=held_ticket
		_cancel_drag()
		if dest>=0 and route.cells[dest]<0:
			selected_queue=ticket
			_tap(dest)
		return
	var valid: bool=moved and dest>=0 and route.cells[dest]<0
	_cancel_drag()
	if valid:
		selected=source
		selected_queue=-1
		_tap(dest)

func _cancel_drag() -> void:
	door_pointer=-2
	door_side=0.0
	grabbed=-1
	if boarding_token!=null:
		boarding_token.hide()
	direct_board=false
	direct_moved=false
	held_ticket=-1
	pointer=-2
	moved=false
	var restore_hint:=not forecast_hint.is_empty()
	forecast_hint=""
	forecast_cell=-2
	_show_second_seat(-1)
	carriage.show_future_paths({})
	carriage.preview_drop(-1)
	if restore_hint and route is Dispatch:
		_refresh()

func _notification(what: int) -> void:
	if what==NOTIFICATION_APPLICATION_FOCUS_OUT and (pointer!=-2 or door_pointer!=-2) and is_instance_valid(carriage):
		_cancel_drag()
	if is_instance_valid(train_score):
		if what==NOTIFICATION_APPLICATION_PAUSED:
			train_score.set_suspended(true)
		elif what==NOTIFICATION_APPLICATION_RESUMED:
			train_score.set_suspended(false)

func _choose_waiting(index: int) -> void:
	if busy or pause_layer.visible or route_layer.visible or dispatch_layer.visible or route.finished:
		return
	_cancel_drag()
	selected=-1
	selected_queue=index-1 if index>0 and _is_paired(index) and _is_paired(index-1) else index
	_refresh()

func _tap(index: int) -> void:
	if index<0 or index>=12 or busy or route.finished:
		return
	if route.cells[index]>=0:
		if route is Dispatch and route.remaining()==0:
			train_score.cue_event(&"blocked")
			_refresh("Sin cambios disponibles")
			return
		selected=-1 if selected==index else index
		selected_queue=-1
		_refresh()
		return
	var before: Dictionary = route.snapshot()
	if selected>=0 and route.move(selected,index):
		carriage.relocate(selected,index,reduced)
	elif selected_queue>=0 and route.board(index,selected_queue):
		for i in range(route.cells.size()):
			if before["cells"][i]<0 and route.cells[i]>=0:
				carriage.place(i,route.cells[i],route.boarding_door(i),reduced)
	else:
		if selected>=0 or selected_queue>=0:
			train_score.cue_event(&"blocked")
		if selected>=0 and route is Dispatch and route.remaining()==0:
			_refresh("Sin cambios disponibles")
		return
	train_score.cue_event(&"seat")
	_remember(before)
	selected=-1
	selected_queue=0 if route.waiting.size() else -1
	_save()
	_refresh()

func _remember(before: Dictionary) -> void:
	history.push_back(before)
	if history.size()>HISTORY_LIMIT:
		history.pop_front()

func _depart() -> void:
	if busy or pause_layer.visible or route_layer.visible or dispatch_layer.visible:
		return
	if route.finished:
		if route is Shift and route.job_id+1<Shift.SERVICES.size():
			_choose_shift(route.job_id+1)
		elif route is Dispatch:
			_open_dispatch()
		else:
			_replay()
		return
	_cancel_drag()
	var prior_stop:int=route.stop
	var paths: Dictionary=route.preview(prior_stop)
	var before:=route.snapshot() if route is Dispatch else {}
	if not route.depart():
		var failure:="Hay viajeros atrapados"
		if route is Dispatch:
			if route.phase()=="load": failure="Nadie se queda en el andén"
			elif route.express and route.stop>route.first() and route.blocked()==0 and route.connection_late_count()>0:
				failure="Enlace demasiado lejos"
		train_score.cue_event(&"blocked")
		_refresh(failure)
		return
	carriage.guide_doors([])
	if route is Dispatch:
		_remember(before)
	else:
		history=[]
	peek=false
	selected=-1
	selected_queue=0 if route.waiting.size() else -1
	if route.finished:
		_record_run()
		train_score.cue_event(&"arrive")
	else:
		train_score.cue_event(&"doors")
	var animation:=0.0
	var leaving_order:=0
	for i: int in paths:
		animation=maxf(animation,carriage.exit_route(paths[i],reduced,minf(.075,.019*leaving_order)))
		leaving_order+=1
	if not reduced and not route.finished and route.stop!=prior_stop and carriage.has_method("departure"):
		animation=maxf(animation,carriage.departure(animation))
	_save()
	if reduced or animation==0.0:
		_refresh()
		if not route.finished:
			_arrival_cue(prior_stop)
	if not reduced:
		busy=true
		get_tree().create_timer(maxf(.30,animation)).timeout.connect(func():
			busy=false
			if animation>0.0:
				_refresh()
				_arrival_cue(prior_stop))

func _arrival_cue(prior_stop: int) -> void:
	if not route.finished and route.stop!=prior_stop:
		train_score.cue_event(&"arrive")

func _undo() -> void:
	if busy or history.is_empty() or pause_layer.visible or route_layer.visible or dispatch_layer.visible:
		return
	_cancel_drag()
	var old_stop:=route.stop
	if not route.restore(history.back()):
		return
	history.pop_back()
	if route.stop!=old_stop:
		peek=false
	carriage.setup(route.cells)
	selected=-1
	selected_queue=0 if route.waiting.size() else -1
	_refresh()
	_save()

func _record_run() -> void:
	if route is Dispatch:
		var id:=str(route.job_id)
		var marks:=shift_marks if route is Shift else (express_marks if route.express else dispatch_marks)
		marks[id]=mini(route.moves,int(marks.get(id,100)))
		return
	var record: Dictionary=records.get(route.line_id,{})
	var old_score:=int(record.get("score",-1))
	var old_moves:=int(record.get("moves",1000000))
	if route.score>old_score or (route.score==old_score and route.moves<old_moves):
		records[route.line_id]={"score":route.score,"moves":route.moves,"medal":route.medal()}
	best=maxi(best,route.score)

func _replay() -> void:
	_cancel_drag()
	route.restart()
	carriage.setup(route.cells)
	history=[]
	busy=false
	peek=false
	selected=-1
	selected_queue=0
	pause_layer.hide()
	_refresh()
	_save()

func _save() -> void:
	if testing:
		return
	var temp := SAVE_FILE+".tmp"
	var file := FileAccess.open(temp, FileAccess.WRITE)
	if file==null:
		return
	var saved_route:=classic if route is Dispatch else route
	var save_data := {"format":2,"route":saved_route.snapshot(),"best":best,"records":records,"checkpoints":checks,"reduced":reduced,"music":music_on,"dispatch":dispatch_marks,"connections":express_marks,"services":shift_marks,"service_cursor":-1}
	if route is Shift:
		save_data["service_cursor"]=mini(route.job_id+1,Shift.SERVICES.size()-1) if route.finished else route.job_id
		if not OS.has_feature("web") and not route.finished:
			save_data["service_revision"]=route.revision()
			save_data["service_state"]=route.snapshot()
			save_data["service_undo"]=history
	file.store_string(JSON.stringify(save_data))
	file.close()
	DirAccess.rename_absolute(ProjectSettings.globalize_path(temp),ProjectSettings.globalize_path(SAVE_FILE))

func _load() -> void:
	if not FileAccess.file_exists(SAVE_FILE):
		return
	var parser := JSON.new()
	if parser.parse(FileAccess.get_file_as_string(SAVE_FILE)) != OK:
		return
	var json: Variant = parser.data
	if not json is Dictionary or not Route._integer(json.get("format"),1,2) or not json.get("route") is Dictionary:
		return
	if route.restore(json["route"]):
		resume_service=-1
		var service_cursor: Variant=json.get("service_cursor",-1)
		if Route._integer(service_cursor,0,Shift.SERVICES.size()-1):
			resume_service=int(service_cursor)
			if not OS.has_feature("web") and json.get("service_state") is Dictionary:
				resume_state=json["service_state"]
				if json.get("service_revision") is String:
					resume_revision=json["service_revision"]
				if json.get("service_undo") is Array:
					resume_undo=json["service_undo"]
		_load_dispatch_marks(json.get("services"),shift_marks,Shift.SERVICES)
		var saved_best: Variant=json.get("best")
		if saved_best is float or saved_best is int:
			best=clampi(int(saved_best),0,100000)
		var incoming: Variant=json.get("records")
		if incoming is Dictionary:
			for id: String in Route.ROUTE_ORDER:
				var entry: Variant=incoming.get(id)
				if entry is Dictionary and Route._integer(entry.get("score"),0,100000) and Route._integer(entry.get("moves"),0,1000000) and Route._integer(entry.get("medal"),0,3):
					records[id]=entry
		if best>0 and not records.has(route.line_id):
			records[route.line_id]={"score":best,"moves":1000000,"medal":0}
		best=int(records.get(route.line_id,{}).get("score",best))
		var resumes: Variant=json.get("checkpoints")
		if resumes is Dictionary:
			for id: String in Route.ROUTE_ORDER:
				var checkpoint: Variant=resumes.get(id)
				var trial:=Route.new()
				if checkpoint is Dictionary and trial.restore(checkpoint) and trial.line_id==id:
					checks[id]=trial.snapshot()
		reduced=json.get("reduced")==true
		music_on=json.get("music",true)!=false
		_load_dispatch_marks(json.get("dispatch"),dispatch_marks)
		_load_dispatch_marks(json.get("connections"),express_marks)

func _restore_shift_session(turn: Shift) -> void:
	# Active service is optional in old format-2 saves. Scores and Classic
	# remain readable even when the new optional board or history is stale.
	if resume_revision!=turn.revision() or resume_state.get("finished")!=false or not turn.restore(resume_state):
		return
	if resume_undo.size()>HISTORY_LIMIT:
		return
	var history_check:=Shift.new()
	history_check.configure(turn.job_id)
	var validated: Array[Dictionary]=[]
	for value: Variant in resume_undo:
		if not value is Dictionary or value.get("finished")!=false or not history_check.restore(value):
			return
		validated.append(history_check.snapshot())
	history.assign(validated)

func _load_dispatch_marks(raw: Variant, target: Dictionary, definitions: Array = Dispatch.JOBS) -> void:
	if not raw is Dictionary: return
	for id in range(definitions.size()):
		var mark: Variant=raw.get(str(id))
		if Route._integer(mark,0,definitions[id][3]):
			target[str(id)]=int(mark)

func _plate(bounds: Rect2, tone: Color) -> ColorRect:
	var rect := ColorRect.new()
	rect.position=bounds.position
	rect.size=bounds.size
	rect.color=tone
	rect.mouse_filter=Control.MOUSE_FILTER_IGNORE
	add_child(rect)
	return rect

func _label(pos: Vector2, dimensions: Vector2, content: String, size_: int, ink: Color, centered := false, where: Node = self) -> Label:
	var item := Label.new()
	item.position=pos
	item.size=dimensions
	item.text=content
	item.vertical_alignment=VERTICAL_ALIGNMENT_CENTER
	if centered:
		item.horizontal_alignment=HORIZONTAL_ALIGNMENT_CENTER
	item.add_theme_color_override("font_color",ink)
	if where==self:
		item.add_theme_color_override("font_outline_color",Color("#f8f2de"))
		item.add_theme_constant_override("outline_size",3)
		item.add_theme_color_override("font_color",INK)
	item.add_theme_font_override("font",FONT_SIGN)
	item.add_theme_font_size_override("font_size",size_)
	where.add_child(item)
	return item

func _button(content: String, pos: Vector2, dimensions: Vector2, paper: Color, ink: Color, size_: int, where: Node = self) -> Button:
	var item := Button.new()
	item.position=pos
	item.size=dimensions
	item.text=content
	_decoration(item,paper,ink,size_)
	where.add_child(item)
	return item

func _decoration(item: Button, paper: Color, ink: Color, size_: int) -> void:
	item.add_theme_font_override("font",FONT_SIGN)
	item.add_theme_font_size_override("font_size",size_)
	item.add_theme_color_override("font_color",ink)
	item.add_theme_color_override("font_hover_color",ink)
	item.add_theme_color_override("font_focus_color",ink)
	item.add_theme_color_override("font_pressed_color",ink)
	item.add_theme_color_override("font_disabled_color",BOARD_MUTED)
	item.add_theme_stylebox_override("normal",_style(paper,Color.TRANSPARENT,2))
	item.add_theme_stylebox_override("hover",_style(paper.lerp(Color.WHITE,.08),Color.TRANSPARENT,2))
	item.add_theme_stylebox_override("pressed",_style(paper.darkened(.13),Color.TRANSPARENT,2))
	item.add_theme_stylebox_override("disabled",_style(BOARD,EDGE,2))
	item.add_theme_stylebox_override("focus",_style(Color.TRANSPARENT,SIGNAL if ink==BOARD_TEXT else INK,2))

func _style(paper: Color, border: Color, radius: int) -> StyleBoxFlat:
	var style := StyleBoxFlat.new()
	style.bg_color=paper
	style.set_corner_radius_all(radius)
	style.border_color=border
	style.set_border_width_all(0 if border.a==0 else 2)
	style.content_margin_left=9
	style.content_margin_right=9
	return style
